import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { parsePipeline } from '../src/main/engine/pipeline/index.ts';
import { previewPipeline } from '../src/main/engine/preview/index.ts';
import { createChangeBudget, trackChanges } from '../src/main/engine/variables/index.ts';

function node(id: string, type: string, options: Record<string, unknown> = {}) {
  return { id, type, options, position: { x: 0, y: 0 } };
}

test('미리보기는 반복 안의 단계마다 바뀐 변수만 보여 주고 2,000자에서 자른다', async (context) => {
  const root = mkdtempSync(join(tmpdir(), 'tag-in-preview-values-'));
  const source = join(root, 'sample.txt');

  writeFileSync(source, 'x'.repeat(2001));
  context.after(() => rmSync(root, { recursive: true, force: true }));

  const range = {
    source: 'range',
    from: '1',
    to: '3',
    step: '1',
    itemName: 'item',
    indexName: 'index',
  };
  const pipeline = parsePipeline({
    schemaVersion: 1,
    id: 'values',
    name: '값 시험',
    variables: {
      total: { type: 'number', initial: 0 },
      kept: { type: 'text', initial: '처음값' },
      text: { type: 'text', initial: '' },
    },
    nodes: [
      node('manual', 'manual'),
      node('each', 'forEach', range),
      node('sum', 'set', { name: 'total', operation: 'add', value: 'item' }),
      node('same', 'set', { name: 'kept', operation: 'assign', value: 'kept' }),
      node('read', 'readFile', { source: 'current', into: 'text' }),
    ],
    edges: [
      { from: 'manual', fromPort: 'out', to: 'each' },
      { from: 'each', fromPort: 'body', to: 'sum' },
      { from: 'sum', fromPort: 'out', to: 'same' },
      { from: 'each', fromPort: 'done', to: 'read' },
    ],
  });

  const [preview] = await previewPipeline(pipeline, [source], [root], undefined, undefined, true);
  const changesOf = (operation: string) => {
    return preview.steps
      .filter((step) => step.operation === operation)
      .map((step) => step.variables);
  };

  assert.equal(preview.error, undefined);
  assert.deepEqual(changesOf('set'), [
    [{ name: 'total', value: '1' }],
    undefined,
    [{ name: 'total', value: '3' }],
    undefined,
  ]);
  assert.deepEqual(changesOf('forEach')[0], [
    { name: 'item', value: '1' },
    { name: 'index', value: '0' },
  ]);
  assert.deepEqual(changesOf('readFile'), [
    [{ name: 'text', value: 'x'.repeat(2000), truncated: true }],
  ]);
});

async function previewValues(
  context: TestContext,
  design: object,
  catalogDesigns: object[] = [],
  content = 'sample',
  collectsVariables = true,
) {
  const root = mkdtempSync(join(tmpdir(), 'tag-in-preview-values-'));
  const source = join(root, 'sample.txt');

  writeFileSync(source, content);
  context.after(() => rmSync(root, { recursive: true, force: true }));

  const pipeline = parsePipeline(design);
  const others = catalogDesigns.map((other) => parsePipeline(other));
  const catalog = new Map([pipeline, ...others].map((entry) => [entry.id, entry]));
  const [preview] = await previewPipeline(
    pipeline,
    [source],
    [root],
    undefined,
    catalog,
    collectsVariables,
  );

  return preview;
}

function chain(id: string, nodes: ReturnType<typeof node>[], port = 'out') {
  const edges = nodes.slice(1).map((next, index) => {
    const from = nodes[index];
    const fromPort = from.type === 'extract' || from.type === 'wait' ? port : 'out';

    return { from: from.id, fromPort, to: next.id };
  });

  return { schemaVersion: 1, id, name: id, nodes, edges };
}

test('호출한 함수 안의 단계와 반환값을 보여 준다', async (context) => {
  const child = chain('child', [
    node('function', 'function', { parameters: { suffix: 'text' } }),
    node('open', 'open'),
    node('return', 'return', { value: 'suffix + "-result"' }),
  ]);
  const caller = chain('caller', [
    node('manual', 'manual'),
    node('call', 'call', { pipeline: 'child', arguments: { suffix: '"nested"' }, into: 'answer' }),
  ]);
  const variables = { answer: { type: 'text', initial: '' } };

  const preview = await previewValues(context, { ...caller, variables }, [child]);
  const changes = preview.steps.map((step) => [step.operation, step.variables]);

  assert.equal(preview.error, undefined);
  assert.deepEqual(changes, [
    ['open', [{ name: 'suffix', value: 'nested' }]],
    ['return', undefined],
    ['call', [{ name: 'answer', value: 'nested-result' }]],
  ]);
});

test('값 추출로 새로 생긴 변수를 보여 준다', async (context) => {
  const extract = { source: 'name', pattern: '^(?<stem>sam)' };
  const nodes = [
    node('manual', 'manual'),
    node('extract', 'extract', extract),
    node('open', 'open'),
  ];

  const preview = await previewValues(context, chain('extract', nodes, 'found'));
  const changes = preview.steps.map((step) => step.variables);

  assert.equal(preview.error, undefined);
  assert.deepEqual(changes, [[{ name: 'stem', value: 'sam' }], undefined]);
});

test('실패를 이어 가는 단계에 error와 errorNode를 보여 준다', async (context) => {
  const nodes = [
    node('manual', 'manual'),
    node('wait', 'wait', { seconds: '3600 + 1' }),
    node('open', 'open'),
  ];

  const preview = await previewValues(context, chain('recover', nodes, 'error'));
  const [failed, next] = preview.steps;
  const names = failed.variables?.map((change) => change.name);

  assert.deepEqual(names, ['error', 'errorNode']);
  assert.equal(failed.variables?.[1].value, 'wait');
  assert.equal(next.variables, undefined);
});

test('미리보기 한 번의 변수 글자가 200,000자를 넘으면 생략했다고 남긴다', async (context) => {
  const range = { source: 'range', from: '0', to: '150', step: '1' };
  const design = {
    schemaVersion: 1,
    id: 'limit',
    name: 'limit',
    variables: { text: { type: 'text', initial: '' } },
    nodes: [
      node('manual', 'manual'),
      node('each', 'forEach', { ...range, itemName: 'item', indexName: 'index' }),
      node('read', 'readFile', { source: 'current', into: 'text' }),
      node('clear', 'set', { name: 'text', operation: 'delete' }),
    ],
    edges: [
      { from: 'manual', fromPort: 'out', to: 'each' },
      { from: 'each', fromPort: 'body', to: 'read' },
      { from: 'read', fromPort: 'out', to: 'clear' },
    ],
  };

  const preview = await previewValues(context, design, [], 'x'.repeat(2000));
  const changes = preview.steps.flatMap((step) => step.variables ?? []);
  const total = changes.reduce((sum, { name, value }) => sum + name.length + value.length, 0);

  assert.equal(preview.error, undefined);
  assert.ok(total <= 200_000, String(total));
  assert.ok(preview.steps.some((step) => step.variablesOmitted === true));
});

test('타입만 바뀐 값도 변경이고 서로게이트 쌍은 끊지 않는다', () => {
  const take = trackChanges({ code: '1' }, createChangeBudget());
  const long = `${'x'.repeat(1999)}😀`;

  assert.deepEqual(take({ code: 1 }), { variables: [{ name: 'code', value: '1' }] });
  assert.deepEqual(take({ code: long }), {
    variables: [{ name: 'code', value: 'x'.repeat(1999), truncated: true }],
  });
});

test('선택 인자를 켜지 않으면 변수 값을 계산하지 않는다', async (context) => {
  const nodes = [
    node('manual', 'manual'),
    node('set', 'set', { name: 'text', operation: 'assign', value: '"changed"' }),
  ];
  const variables = { text: { type: 'text', initial: '' } };
  const design = { ...chain('off', nodes), variables };

  const preview = await previewValues(context, design, [], 'sample', false);

  assert.equal(preview.steps.length, 1);
  assert.equal(preview.steps[0].variables, undefined);
});
