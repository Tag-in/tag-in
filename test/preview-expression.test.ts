import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { parsePipeline } from '../src/main/engine/pipeline/index.ts';
import { listSources, previewExpression } from '../src/main/engine/preview/index.ts';
import { createVariableStore } from '../src/main/engine/variables/index.ts';

function node(id: string, type: string, options: Record<string, unknown> = {}) {
  return { id, type, options, position: { x: 0, y: 0 } };
}

function setup(context: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'tag-in-live-'));
  const watched = join(root, 'watched');
  const data = join(root, 'data');

  mkdirSync(watched);
  mkdirSync(data);
  context.after(() => rmSync(root, { recursive: true, force: true }));

  return { watched, data, store: createVariableStore(data) };
}

function draft(folder: string, target: ReturnType<typeof node>) {
  return {
    schemaVersion: 1,
    id: 'live',
    name: '실시간 시험',
    variables: {
      kept: { type: 'number', initial: 1, persistent: true },
      plain: { type: 'text', initial: '처음값' },
      total: { type: 'number', initial: 0 },
      other: { type: 'text', initial: '' },
    },
    nodes: [
      node('start', 'watch', { folder }),
      node('sum', 'set', { name: 'total', operation: 'add', value: '1' }),
      target,
    ],
    edges: [
      { from: 'start', fromPort: 'out', to: 'sum' },
      { from: 'sum', fromPort: 'out', to: target.id },
    ],
  };
}

test('식과 새 이름의 결과를 첫 파일과 저장된 값으로 계산하고 아무것도 바꾸지 않는다', async (context) => {
  const { watched, data, store } = setup(context);
  const stored = join(data, 'live.json');

  writeFileSync(join(watched, 'a.txt'), 'a');
  writeFileSync(join(watched, 'b.txt'), 'b');
  writeFileSync(stored, '{"kept":7}');

  const wait = draft(watched, node('target', 'wait', { seconds: 'kept + 1' }));
  const rename = draft(watched, node('target', 'rename', { template: '${plain}_${name}' }));
  const long = draft(
    watched,
    node('target', 'set', {
      name: 'other',
      operation: 'assign',
      value: 'padStart("", 1000, "a") + padStart("", 1000, "b") + "c"',
    }),
  );

  const waited = await previewExpression(wait, 'target', 'seconds', [watched], store);
  const renamed = await previewExpression(rename, 'target', 'template', [watched], store);
  const cut = await previewExpression(long, 'target', 'value', [watched], store);

  assert.deepEqual(waited, { text: '8', file: 'a.txt' });
  assert.deepEqual(renamed, { text: '처음값_a.txt', file: 'a.txt' });
  assert.equal(cut?.text.length, 2000);
  assert.deepEqual(readdirSync(watched), ['a.txt', 'b.txt']);
  assert.deepEqual(readdirSync(data), ['live.json']);
  assert.equal(readFileSync(stored, 'utf8'), '{"kept":7}');
});

test('문자열 입력칸은 실행 때처럼 렌더링하고 고정 글자는 건너뛴다', async (context) => {
  const { watched, data, store } = setup(context);

  writeFileSync(join(watched, 'a.txt'), 'a');

  const preview = (type: string, options: Record<string, unknown>, key: string) => {
    const pipeline = draft(watched, node('target', type, options));

    return previewExpression(pipeline, 'target', key, [watched], store);
  };
  const made = { folder: data, name: '${name}?.md', content: '?${name}' };

  const subfolder = await preview('move', { folder: data, subfolder: '${ext}?/x' }, 'subfolder');
  const fileName = await preview('writeFile', made, 'name');
  const content = await preview('writeFile', made, 'content');
  const message = await preview('notify', { message: '${name}: 끝' }, 'message');
  const record = await preview(
    'appendRecord',
    { folder: data, name: '${name}', columns: ['name'] },
    'name',
  );
  const fixed = await preview('notify', { message: '끝' }, 'message');

  assert.equal(subfolder?.text, join('txt_', 'x'));
  assert.equal(fileName?.text, 'a_.md');
  assert.equal(content?.text, '?a');
  assert.equal(message?.text, 'a: 끝');
  assert.equal(record?.text, 'a.csv');
  assert.equal(fixed, undefined);
  assert.deepEqual(readdirSync(data), []);
});

test('다른 곳의 검증 문제와 입력칸의 문제를 구분한다', async (context) => {
  const { watched, store } = setup(context);

  writeFileSync(join(watched, 'a.txt'), 'a');

  const own = draft(watched, node('target', 'notify', { message: '${nothing}' }));
  const other = draft(watched, node('target', 'notify', { message: '${name}' }));

  other.nodes[1].options = { name: 'total', operation: 'add', value: '' };

  const ownResult = await previewExpression(own, 'target', 'message', [watched], store);
  const otherResult = await previewExpression(other, 'target', 'message', [watched], store);

  assert.equal(ownResult?.isError, true);
  assert.deepEqual(otherResult, { text: '파이프라인의 다른 문제를 먼저 고치면 계산합니다' });
});

test('오류, 실행해야 아는 값, 정규식, 파일 없음을 알린다', async (context) => {
  const { watched, store } = setup(context);
  const preview = (value: string, allowed = [watched]) => {
    const pipeline = draft(
      watched,
      node('target', 'set', { name: 'other', operation: 'assign', value }),
    );

    return previewExpression(pipeline, 'target', 'value', allowed, store);
  };

  const empty = await preview('1 + 1');

  assert.equal(empty?.text, '감시 폴더에 미리 계산해 볼 파일이 없습니다');

  writeFileSync(join(watched, 'a.txt'), 'a');

  const failed = await preview('1 / 0');
  const broken = await preview('1 +');
  const changed = await preview('total + 1');
  const regex = await preview('[matches(name, "(a+)+$")]');
  const refused = await preview('name', []);

  assert.equal(failed?.isError, true);
  assert.equal(failed?.file, 'a.txt');
  assert.match(failed?.text, /0/);
  assert.equal(broken?.isError, true);
  assert.deepEqual(changed, { text: '실행해야 알 수 있습니다' });
  assert.deepEqual(regex, { text: '정규식을 쓰는 식은 미리보기에서 확인하세요' });
  assert.equal(refused?.isError, true);
  assert.equal(refused?.file, undefined);
});

test('긴 계산은 시간 상한에서 멈춘다', async (context) => {
  const { watched, store } = setup(context);

  writeFileSync(join(watched, 'a.txt'), 'a');

  const slow = '${len(replace(padStart("",1000,"a"),"a",padStart("",1000,"b")))}';
  const message = slow.repeat(2000);
  const pipeline = draft(watched, node('target', 'notify', { message }));
  const result = await previewExpression(pipeline, 'target', 'message', [watched], store);

  assert.deepEqual(result, {
    text: '계산이 오래 걸립니다. 미리보기에서 확인하세요',
    file: 'a.txt',
  });
});

test('첫 파일은 경로 순서로 고르고 빈 파일은 건너뛴다', async (context) => {
  const { watched, store } = setup(context);

  mkdirSync(join(watched, 'a'));
  writeFileSync(join(watched, '0.txt'), '');
  writeFileSync(join(watched, 'b.txt'), 'b');
  writeFileSync(join(watched, 'a', 'z.txt'), 'z');

  const pipeline = draft(watched, node('target', 'notify', { message: '${name}' }));

  pipeline.nodes[0].options = { folder: watched, depth: 1 };

  const [first] = await listSources(parsePipeline(pipeline), [watched]);
  const result = await previewExpression(pipeline, 'target', 'message', [watched], store);

  assert.equal(first, join(watched, 'a', 'z.txt'));
  assert.equal(result?.file, 'z.txt');
});

test('실행과 같은 타입과 범위 검사를 거치고 빈 하위 폴더를 알린다', async (context) => {
  const { watched, data, store } = setup(context);

  writeFileSync(join(watched, 'a.txt'), 'a');

  const preview = (type: string, options: Record<string, unknown>, key: string) => {
    const pipeline = draft(watched, node('target', type, options));

    return previewExpression(pipeline, 'target', key, [watched], store);
  };
  const range = { source: 'range', itemName: 'item', indexName: 'at', from: '1', to: '3' };
  const list = { source: 'list', itemName: 'item', indexName: 'at', list: '1' };

  const failures = [
    await preview('set', { name: 'kept', operation: 'assign', value: '"abc"' }, 'value'),
    await preview('set', { name: 'kept', operation: 'add', value: '"abc"' }, 'value'),
    await preview('wait', { seconds: '0 - 5' }, 'seconds'),
    await preview('while', { condition: '1' }, 'condition'),
    await preview('forEach', list, 'list'),
    await preview('forEach', { ...range, from: '"a"' }, 'from'),
    await preview('forEach', { ...range, to: 'true' }, 'to'),
    await preview('forEach', { ...range, step: '0' }, 'step'),
  ];
  const empty = await preview('move', { folder: data, subfolder: '${""}' }, 'subfolder');

  for (const failure of failures) {
    assert.equal(failure?.isError, true);
  }

  assert.equal(empty?.text, '하위 폴더 이름이 비어 있어 대상 폴더에 바로 들어갑니다');
});

test('실행해야 아는 이름을 쓰면 값을 만들지 않는다', async (context) => {
  const { watched, data, store } = setup(context);

  const unknownFor = async (before: ReturnType<typeof node>, name: string) => {
    const target = node('target', 'notify', { message: `\${${name}}` });
    const pipeline = draft(watched, target);

    pipeline.nodes[1] = before;
    pipeline.edges = [
      { from: 'start', fromPort: 'out', to: before.id },
      {
        from: before.id,
        fromPort:
          ({ forEach: 'body', extract: 'found' } as Record<string, string>)[before.type] ?? 'out',
        to: 'target',
      },
    ];

    if (name === 'error' || name === 'errorNode') {
      pipeline.edges[1].fromPort = 'error';
    }

    const result = await previewExpression(pipeline, 'target', 'message', [watched], store);

    assert.deepEqual(result, { text: '실행해야 알 수 있습니다' }, name);
  };
  const loop = node('sum', 'forEach', {
    source: 'range',
    from: '1',
    to: '3',
    itemName: 'item',
    indexName: 'at',
  });
  const read = node('sum', 'readFile', { source: 'current', into: 'plain' });
  const pdf = node('sum', 'pdf', { into: 'plain', pageCountInto: 'total' });
  const extract = node('sum', 'extract', { source: 'name', pattern: '(?<company>a+)' });
  const move = node('sum', 'move', { folder: data });

  await unknownFor(loop, 'item');
  await unknownFor(loop, 'at');
  await unknownFor(read, 'plain');
  await unknownFor(pdf, 'total');
  await unknownFor(extract, 'company');
  await unknownFor(move, 'error');
  await unknownFor(move, 'errorNode');

  const called = draft(watched, node('target', 'notify', { message: '${amount}' }));

  called.nodes = [
    node('start', 'function', { parameters: { amount: 'number' } }),
    node('target', 'notify', { message: '${amount}' }),
  ];
  called.edges = [{ from: 'start', fromPort: 'out', to: 'target' }];

  const parameter = await previewExpression(called, 'target', 'message', [watched], store);

  assert.deepEqual(parameter, { text: '실행해야 알 수 있습니다' });
});

test('명령 출력 이름과 읽을 파일 이름은 정리해 보여 준다', async (context) => {
  const { watched, data, store } = setup(context);

  writeFileSync(join(watched, 'a.txt'), 'a');

  const command = draft(
    watched,
    node('target', 'command', {
      program: 'program',
      arguments: '{output}',
      folder: data,
      name: '${name}?',
      extension: 'mp4',
    }),
  );
  const read = draft(
    watched,
    node('target', 'readFile', {
      source: 'folder',
      folder: data,
      name: '${name}?.txt',
      into: 'plain',
    }),
  );

  const output = await previewExpression(command, 'target', 'name', [watched], store);
  const input = await previewExpression(read, 'target', 'name', [watched], store);

  assert.equal(output?.text, 'a_.mp4');
  assert.equal(input?.text, 'a_.txt');
});
