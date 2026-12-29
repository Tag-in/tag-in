import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { nodeReadsContent } from '../src/main/app/content-reads.ts';
import { parseTable } from '../src/main/engine/content/index.ts';
import { parsePipeline } from '../src/main/engine/pipeline/index.ts';
import { previewPipeline } from '../src/main/engine/preview/index.ts';
import { openRunLog } from '../src/main/engine/run-log/index.ts';
import { retryRun, runPipeline } from '../src/main/engine/runner/index.ts';
import { undoRun } from '../src/main/engine/undo/index.ts';
import { runChecks } from '../src/shared/pipeline/index.ts';

type Step = [type: string, options: Record<string, unknown>];

const VARIABLES = { rows: { type: 'list', initial: [] } };

const COMMA = { delimiter: ',', hasHeader: true } as const;

const READ: Step = ['readTable', { source: 'current', into: 'rows' }];

function pipelineOf(steps: Step[]) {
  const position = { x: 0, y: 0 };
  const nodes = [['manual', {}] as Step, ...steps].map(([type, options], index) => {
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
  const root = mkdtempSync(join(tmpdir(), 'tag-in-table-'));
  const output = join(root, 'out');
  const source = join(root, 'sample.csv');
  const log = openRunLog(join(root, 'log.db'));
  const trashed: string[] = [];

  async function trash(path: string): Promise<void> {
    trashed.push(path);
    rmSync(path);
  }

  mkdirSync(output);
  writeFileSync(source, '\u{FEFF}이름,메모\r\n가,"쉼표, ""따옴표""\n줄 바꿈"\r\n나,\r\n');
  context.after(() => {
    log.close();
    rmSync(root, { recursive: true, force: true });
  });

  return { root, output, source, log, trash, trashed };
}

function writing(folder: string, rows = 'rows', columns?: string): Step {
  const options = { folder, name: 'result.csv', rows };

  return ['writeTable', columns === undefined ? options : { ...options, columns }];
}

test('읽어서 다시 쓰고 다시 읽으면 값이 같다', async (context) => {
  const { root, output, source, log } = setup(context);
  const result = await runPipeline(pipelineOf([READ, writing(output)]), source, [root], log);
  const written = readFileSync(join(output, 'result.csv'), 'utf8');
  const original = readFileSync(source, 'utf8').slice(1);

  assert.equal(result.status, 'succeeded');
  assert.deepEqual(parseTable(written, COMMA), parseTable(original, COMMA));
  assert.equal(parseTable(written, COMMA)[0].get('메모'), '쉼표, "따옴표"\n줄 바꿈');
});

test('구분 글자, 첫 줄, 빈 파일과 마지막 줄 바꿈을 처리한다', () => {
  const tabbed = parseTable('a\tb\n', { delimiter: '\t', hasHeader: false });
  const expected = new Map([
    ['열1', 'a'],
    ['열2', 'b'],
  ]);

  assert.deepEqual(parseTable('', COMMA), []);
  assert.deepEqual(tabbed, [expected]);
  assert.equal(parseTable('a\n\n', COMMA).length, 1);
});

test('잘못된 표는 내용 없이 행 번호만 알리고 실패한다', () => {
  const invalid: [string, RegExp][] = [
    ['비밀,비밀\n', /1번째 줄: 열 이름이 겹칩니다/],
    ['a,b\n비밀\n', /2번째 줄: 칸 수/],
    ['a\n"비밀', /2번째 줄: 따옴표/],
    ['a\n"비밀"x\n', /2번째 줄: 닫는 따옴표/],
    [`a\n${'비밀\n'.repeat(10001)}`, /10000개를 넘/],
  ];

  for (const [text, expected] of invalid) {
    assert.throws(
      () => parseTable(text, COMMA),
      (error: Error) => expected.test(error.message) && !error.message.includes('비밀'),
    );
  }

  assert.equal(parseTable(`a\n${'1\n'.repeat(10000)}`, COMMA).length, 10000);
});

test('1MiB를 넘거나 텍스트가 아닌 파일은 읽지 않는다', async (context) => {
  const { root, source, log } = setup(context);
  const pipeline = pipelineOf([READ]);

  writeFileSync(source, 'a'.repeat(1024 * 1024 + 1));

  const large = await runPipeline(pipeline, source, [root], log);

  writeFileSync(source, Buffer.from([0, 1, 2]));

  const binary = await runPipeline(pipeline, source, [root], log);

  assert.match(large.error ?? '', /1MiB/);
  assert.match(binary.error ?? '', /텍스트 파일이 아니/);
});

test('열 순서를 정해 쓰고 없는 칸은 비우며 수식은 막는다', async (context) => {
  const { root, output, source, log } = setup(context);
  const ordered = writing(output, '[{"a": "=1", "b": 2}, {}]', '["b", "a", "c"]');
  const empty = writing(output, '[]', '["a"]');

  await runPipeline(pipelineOf([ordered, empty]), source, [root], log);

  const [first, second] = log.stepsOf(1);

  assert.equal(readFileSync(first.to ?? '', 'utf8'), "b,a,c\r\n2,'=1,\r\n,,\r\n");
  assert.equal(readFileSync(second.to ?? '', 'utf8'), 'a\r\n');
});

test('쓸 수 없는 행과 열은 파일을 만들지 않고 실패한다', async (context) => {
  const { root, output, source, log } = setup(context);
  const invalid = [
    writing(output, '[]'),
    writing(output, '[1]'),
    writing(output, '[{"a": [1]}]'),
    writing(output, '[{"a": {}}]'),
    writing(output, '[{"a": 1}, {"b": 2}]'),
    writing(output, '[]', '[]'),
  ];

  for (const step of invalid) {
    const result = await runPipeline(pipelineOf([step]), source, [root], log);

    assert.equal(result.status, 'failed');
  }

  assert.deepEqual(readdirSync(output), []);
});

test('목록이 아닌 식과 모르는 변수는 검사에서 차단한다', () => {
  const invalid = [writing('/out', '1'), writing('/out', 'missing'), writing('/out', '[]', '"a"')];

  for (const step of invalid) {
    const results = runChecks(pipelineOf([step]), { programIds: new Set() });

    assert.notEqual(results.length, 0);
  }
});

test('미리보기는 파일을 만들지 않고 되돌리기는 만든 파일만 버린다', async (context) => {
  const { root, output, source, log, trash, trashed } = setup(context);
  const pipeline = pipelineOf([READ, writing(output)]);
  const [preview] = await previewPipeline(pipeline, [source], [root]);

  assert.equal(preview.error, undefined);
  assert.deepEqual(readdirSync(output), []);

  await runPipeline(pipeline, source, [root], log);
  await undoRun(1, [root], log, trash);

  assert.deepEqual(trashed, [join(output, 'result.csv')]);
});

test('표를 읽은 실행은 중간부터 재시도할 수 없다', async (context) => {
  const { root, source, log } = setup(context);
  const pipeline = pipelineOf([READ, writing(join(root, 'none'))]);

  await runPipeline(pipeline, source, [root], log);

  await assert.rejects(retryRun(1, pipeline, [root], log), /중간 단계부터 재시도/);
});

test('표 읽기와 사진 변수를 쓰는 표 쓰기는 파일 내용을 읽는 것으로 본다', () => {
  const steps = [READ, writing('/out'), writing('/out', '[{"a": takenYear}]')];
  const [, read, plain, photo] = pipelineOf(steps).nodes;

  assert.equal(nodeReadsContent(read), true);
  assert.equal(nodeReadsContent(plain), false);
  assert.equal(nodeReadsContent(photo), true);
});
