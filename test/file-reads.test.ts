import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { parsePipeline } from '../src/main/engine/pipeline/index.ts';
import { previewPipeline } from '../src/main/engine/preview/index.ts';
import { openRunLog } from '../src/main/engine/run-log/index.ts';
import { retryRun, runPipeline } from '../src/main/engine/runner/index.ts';
import { runChecks, watchScope } from '../src/shared/pipeline/index.ts';
import { renameVariable } from '../src/renderer/features/editor/draft.ts';

type Step = [type: string, options: Record<string, unknown>];

const VARIABLES = {
  text: { type: 'text', initial: '' },
  names: { type: 'list', initial: [] },
};

function pipelineOf(steps: Step[], trigger: Step = ['manual', {}]) {
  const position = { x: 0, y: 0 };
  const nodes = [trigger, ...steps].map(([type, options], index) => {
    return { id: `n${index}`, type, options, position };
  });
  const edges = nodes.slice(1).map((node, index) => {
    return { from: nodes[index].id, fromPort: 'out', to: node.id };
  });

  return parsePipeline({
    schemaVersion: 1,
    id: 'pipeline',
    name: '시험',
    nodes,
    edges,
    variables: VARIABLES,
  });
}

function setup(context: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'tag-in-reads-'));
  const input = join(root, 'in');
  const data = join(input, 'data');
  const source = join(input, 'sample.txt');

  mkdirSync(data, { recursive: true });
  writeFileSync(source, '본문');
  writeFileSync(join(data, 'sample.csv'), 'a,b');
  writeFileSync(join(data, 'other.txt'), 'other');
  context.after(() => rmSync(root, { recursive: true, force: true }));

  return { root, input, data, source };
}

async function messages(steps: Step[], source: string, root: string) {
  const log = openRunLog(join(root, 'log.db'));
  const result = await runPipeline(pipelineOf(steps), source, [join(root, 'in')], log);
  const logged = log.stepsOf(1).map((step) => step.message);

  log.close();

  return { result, logged };
}

test('저장할 변수가 없거나 타입이 다르면 저장 전에 차단한다', () => {
  const invalid: [Step, RegExp][] = [
    [['readFile', { source: 'current', into: 'none' }], /선언/],
    [['readFile', { source: 'current', into: 'names' }], /text 값/],
    [['listFiles', { folder: '/a', into: 'text' }], /list 값/],
  ];

  for (const [step, expected] of invalid) {
    const results = runChecks(pipelineOf([step]), { programIds: new Set() });

    assert.match(results[0]?.message ?? '', expected);
  }
});

test('읽는 폴더는 감시에서 빼지 않는다', () => {
  const pipeline = pipelineOf(
    [
      ['readFile', { source: 'folder', folder: '/in/a', name: 'x', into: 'text' }],
      ['listFiles', { folder: '/in/b', into: 'names' }],
    ],
    ['watch', { folder: '/in' }],
  );

  assert.deepEqual(watchScope(pipeline).destinations, ['/in']);
});

test('현재 파일과 폴더의 파일을 읽고 이름을 나열한다', async (context) => {
  const { root, data, source } = setup(context);
  const { result, logged } = await messages(
    [
      ['readFile', { source: 'current', into: 'text' }],
      ['log', { message: '${text}' }],
      ['readFile', { source: 'folder', folder: data, name: '${name}.csv', into: 'text' }],
      ['log', { message: '${text}' }],
      ['listFiles', { folder: data, patterns: ['*.csv'], into: 'names' }],
      ['log', { message: '${join(names, ",")}' }],
    ],
    source,
    root,
  );

  assert.equal(result.status, 'succeeded', result.error);
  assert.deepEqual([logged[1], logged[3], logged[5]], ['본문', 'a,b', 'sample.csv']);
});

for (const [title, content] of [
  ['1MiB를 넘으면', 'a'.repeat(1024 * 1024 + 1)],
  ['텍스트가 아니면', Buffer.from([1, 0, 2])],
  ['깨진 PDF면', '%PDF-broken'],
  ['NUL이 없는 바이너리면', Buffer.from([0xff, 0x41, 0xff, 0xff])],
] as const) {
  test(`${title} 오류다`, async (context) => {
    const { root, data, source } = setup(context);
    const name = title === '깨진 PDF면' ? 'bad.pdf' : 'bad.txt';

    writeFileSync(join(data, name), content);

    const { result } = await messages(
      [['readFile', { source: 'folder', folder: data, name, into: 'text' }]],
      source,
      root,
    );

    assert.equal(result.status, 'failed');
  });
}

test('허용 폴더 밖과 밖을 가리키는 링크는 읽지 않는다', async (context) => {
  const { root, data, source } = setup(context);

  writeFileSync(join(root, 'secret.txt'), 'secret');
  symlinkSync(join(root, 'secret.txt'), join(data, 'link.txt'));

  const { result } = await messages(
    [['readFile', { source: 'folder', folder: data, name: 'link.txt', into: 'text' }]],
    source,
    root,
  );

  assert.match(result.error ?? '', /허용 폴더 밖/);
});

test('미리보기는 읽되 앞 단계가 바꾼 폴더에서는 멈춘다', async (context) => {
  const { input, data, source } = setup(context);
  const read = pipelineOf([['readFile', { source: 'current', into: 'text' }]]);
  const changed = pipelineOf([
    ['copy', { folder: data }],
    ['listFiles', { folder: data, into: 'names' }],
  ]);

  const [readable] = await previewPipeline(read, [source], [input]);
  const [unknown] = await previewPipeline(changed, [source], [input]);

  assert.equal(readable.error, undefined);
  assert.match(unknown.error ?? '', /실행해야 알 수 있습니다/);
});

test('확장자가 pdf면 머리말이 없어도 텍스트로 읽지 않는다', async (context) => {
  const { root, data, source } = setup(context);

  writeFileSync(join(data, 'fake.pdf'), 'hello');

  const { result } = await messages(
    [['readFile', { source: 'folder', folder: data, name: 'fake.pdf', into: 'text' }]],
    source,
    root,
  );

  assert.equal(result.status, 'failed');
});

test('이름 템플릿은 폴더를 벗어나지 못한다', async (context) => {
  const { root, data, source } = setup(context);

  writeFileSync(join(root, 'in', 'outside.txt'), 'outside');

  for (const [name, expected] of [
    ['../outside.txt', /ENOENT/],
    ['..', /쓸 수 있는 이름/],
  ] as const) {
    const log = openRunLog(join(root, `log-${name.length}.db`));
    const pipeline = pipelineOf([
      ['readFile', { source: 'folder', folder: data, name, into: 'text' }],
    ]);
    const result = await runPipeline(pipeline, source, [join(root, 'in')], log);

    log.close();

    assert.match(result.error ?? '', expected);
  }
});

test('허용 폴더 밖 폴더는 나열하지 않고 링크는 목록에서 뺀다', async (context) => {
  const { root, data, source } = setup(context);

  symlinkSync(join(data, 'other.txt'), join(data, 'link.txt'));

  const outside = await messages([['listFiles', { folder: root, into: 'names' }]], source, root);

  assert.match(outside.result.error ?? '', /허용 폴더 밖/);
  rmSync(join(root, 'log.db'));

  const inside = await messages(
    [
      ['listFiles', { folder: data, into: 'names' }],
      ['log', { message: '${join(names, ",")}' }],
    ],
    source,
    root,
  );

  assert.equal(inside.logged[1], 'other.txt,sample.csv');
});

test('허용 폴더 안을 가리키는 링크도 읽지 않는다', async (context) => {
  const { root, data, source } = setup(context);

  symlinkSync(join(data, 'other.txt'), join(data, 'link.txt'));

  const { result } = await messages(
    [['readFile', { source: 'folder', folder: data, name: 'link.txt', into: 'text' }]],
    source,
    root,
  );

  assert.match(result.error ?? '', /일반 파일이 아닙니다/);
});

test('읽기가 끝난 실행은 재시도를 막고, 읽기에서 실패한 실행은 재시도한다', async (context) => {
  const { root, input, data, source } = setup(context);
  const log = openRunLog(join(root, 'log.db'));

  const later = pipelineOf([
    ['readFile', { source: 'current', into: 'text' }],
    ['readFile', { source: 'folder', folder: data, name: 'missing.txt', into: 'text' }],
  ]);
  const first = pipelineOf([
    ['readFile', { source: 'folder', folder: data, name: 'late.txt', into: 'text' }],
  ]);

  await runPipeline(later, source, [input], log);
  await runPipeline(first, source, [input], log);

  await assert.rejects(retryRun(1, later, [input], log), /읽은 값을 되살릴 수 없어/);

  writeFileSync(join(data, 'late.txt'), 'late');

  const retried = await retryRun(2, first, [input], log);

  assert.equal(retried.status, 'succeeded', retried.error);

  log.close();
});

test('미리보기는 바뀐 파일을 읽지 않는다', async (context) => {
  const { input, data, source } = setup(context);
  const out = join(input, 'out');
  const second = join(input, 'second.txt');
  const target = join(data, 'sample.csv');

  mkdirSync(out);
  writeFileSync(second, 'second');

  async function errorOf(steps: Step[], sources = [source]) {
    const previews = await previewPipeline(pipelineOf(steps), sources, [input]);

    return previews.at(-1)?.error;
  }

  function readFromData(name: string): Step {
    return ['readFile', { source: 'folder', folder: data, name, into: 'text' }];
  }

  const readCurrent: Step = ['readFile', { source: 'current', into: 'text' }];
  const list: Step = ['listFiles', { folder: data, into: 'names' }];
  const appendTo = (folder: string, name: string): Step => {
    return ['appendRecord', { folder, name, columns: ['name'] }];
  };

  const renamed = await errorOf([
    ['copy', { folder: out }],
    ['rename', { template: 'x' }],
    readCurrent,
  ]);

  assert.equal(renamed, undefined);

  const zipped = await errorOf([['zip', { folder: out }], readCurrent]);

  assert.match(zipped ?? '', /실행해야/);

  const copied = await errorOf([['copy', { folder: data }], readFromData('sample.txt')]);

  assert.match(copied ?? '', /실행해야/);

  const appendedBefore = await errorOf(
    [readFromData('sample.csv'), appendTo(data, 'sample')],
    [source, second],
  );

  assert.match(appendedBefore ?? '', /실행해야/);

  const appendedCurrent = await errorOf([appendTo(data, 'sample'), readCurrent], [target]);

  assert.match(appendedCurrent ?? '', /실행해야/);

  const appendedAfterCopy = await errorOf(
    [['copy', { folder: out }], appendTo(out, 'sample'), readCurrent],
    [target],
  );

  assert.match(appendedAfterCopy ?? '', /실행해야/);

  const created = await errorOf([list, appendTo(data, 'new')], [source, second]);

  assert.match(created ?? '', /실행해야/);

  const trashed = await errorOf([readFromData('sample.csv'), ['trash', {}]], [target, source]);

  assert.match(trashed ?? '', /원본이 없습니다/);
});

test('변수 이름을 바꾸면 읽기 노드의 into도 따라간다', () => {
  const pipeline = pipelineOf([
    ['readFile', { source: 'current', into: 'text' }],
    ['listFiles', { folder: '/a', into: 'names' }],
  ]);
  const textRenamed = renameVariable(pipeline, 'text', 'body');
  const renamed = renameVariable(textRenamed, 'names', 'list');

  assert.deepEqual(
    renamed.nodes.slice(1).map((node) => node.options.into),
    ['body', 'list'],
  );
});
