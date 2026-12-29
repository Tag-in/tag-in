import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { historyCli } from '../src/main/cli/history.ts';
import { parsePipeline } from '../src/main/engine/pipeline/index.ts';
import { openRunLog } from '../src/main/engine/run-log/index.ts';
import { locateResult } from '../src/main/engine/result-file/index.ts';
import { retryRun, runPipeline } from '../src/main/engine/runner/index.ts';
import { undoRun } from '../src/main/engine/undo/index.ts';
import type { StepValues } from '../src/shared/ipc/index.ts';

function node(id: string, type: string, options: Record<string, unknown> = {}) {
  return { id, type, options, position: { x: 0, y: 0 } };
}

function onePagePdf(word: string): string {
  const stream = `BT /F1 12 Tf 72 720 Td (${word}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [4 0 R] /Count 1 >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  const body = objects.map((object, index) => `${index + 1} 0 obj\n${object}\nendobj\n`).join('');

  return `%PDF-1.4\n${body}trailer\n<< /Root 1 0 R >>\n%%EOF`;
}

function setup(context: TestContext, content = 'sample') {
  const root = mkdtempSync(join(tmpdir(), 'tag-in-run-values-'));
  const source = join(root, 'sample.txt');
  const database = join(root, 'log.db');

  writeFileSync(source, content);
  context.after(() => rmSync(root, { recursive: true, force: true }));

  return { root, source, database };
}

function chain(nodes: ReturnType<typeof node>[], variables: object = {}, id = 'values') {
  const edges = nodes.slice(1).map((next, index) => {
    return { from: nodes[index].id, fromPort: 'out', to: next.id };
  });

  return parsePipeline({ schemaVersion: 1, id, name: id, variables, nodes, edges });
}

const TEXT = { text: { type: 'text', initial: '' } };

function assign(id: string, value: string) {
  return node(id, 'set', { name: 'text', operation: 'assign', value });
}

test('실행의 단계마다 바뀐 값을 저장하고 실패를 이어 가면 error를 남긴다', async (context) => {
  const { root, source, database } = setup(context);
  const log = openRunLog(database);
  const pipeline = parsePipeline({
    schemaVersion: 1,
    id: 'values',
    name: 'values',
    variables: TEXT,
    nodes: [
      node('manual', 'manual'),
      node('each', 'forEach', {
        source: 'range',
        from: '1',
        to: '3',
        step: '1',
        itemName: 'item',
        indexName: 'index',
      }),
      assign('set', '"값" + text(item)'),
      node('wait', 'wait', { seconds: '3600 + 1' }),
      node('done', 'log', { message: 'done' }),
    ],
    edges: [
      { from: 'manual', fromPort: 'out', to: 'each' },
      { from: 'each', fromPort: 'body', to: 'set' },
      { from: 'each', fromPort: 'done', to: 'wait' },
      { from: 'wait', fromPort: 'error', to: 'done' },
    ],
  });

  const result = await runPipeline(pipeline, source, [root], log);
  const steps = log.stepsWithValues(1);
  const valuesOf = (nodeId: string) => {
    return steps.filter((step) => step.nodeId === nodeId).map((step) => step.variables);
  };

  log.close();

  assert.equal(result.status, 'succeeded');
  assert.deepEqual(valuesOf('set'), [
    [{ name: 'text', value: '값1' }],
    [{ name: 'text', value: '값2' }],
  ]);
  assert.deepEqual(valuesOf('each')[0], [
    { name: 'item', value: '1' },
    { name: 'index', value: '0' },
  ]);
  assert.deepEqual(
    valuesOf('wait')[0]?.map((change) => change.name),
    ['error', 'errorNode'],
  );
  assert.deepEqual(valuesOf('done'), [undefined]);
});

test('호출한 함수 안의 단계와 반환값을 저장한다', async (context) => {
  const { root, source, database } = setup(context);
  const log = openRunLog(database);
  const child = chain(
    [
      node('function', 'function', { parameters: { suffix: 'text' } }),
      node('open', 'open'),
      node('return', 'return', { value: 'suffix + "-result"' }),
    ],
    {},
    'child',
  );
  const caller = chain(
    [
      node('manual', 'manual'),
      node('call', 'call', { pipeline: 'child', arguments: { suffix: '"nested"' }, into: 'text' }),
    ],
    TEXT,
  );

  await runPipeline(caller, source, [root], log, undefined, undefined, {
    readPipeline: async () => child,
  });

  const saved = log.stepsWithValues(1).map((step) => [step.nodeId, step.variables]);

  log.close();

  assert.deepEqual(saved, [
    ['call', [{ name: 'text', value: 'nested-result' }]],
    ['open', [{ name: 'suffix', value: 'nested' }]],
    ['return', undefined],
  ]);
});

test('반복해도 실행 하나의 값은 200,000자를 넘지 않는다', async (context) => {
  const { root, source, database } = setup(context, 'x'.repeat(2000));
  const log = openRunLog(database);
  const output = join(root, 'out');
  const range = { source: 'range', from: '0', to: '150', step: '1' };
  const read = node('read', 'readFile', { source: 'current', into: 'text' });
  const looped = parsePipeline({
    schemaVersion: 1,
    id: 'limit',
    name: 'limit',
    variables: TEXT,
    nodes: [
      node('manual', 'manual'),
      node('each', 'forEach', { ...range, itemName: 'item', indexName: 'index' }),
      read,
      node('clear', 'set', { name: 'text', operation: 'delete' }),
    ],
    edges: [
      { from: 'manual', fromPort: 'out', to: 'each' },
      { from: 'each', fromPort: 'body', to: 'read' },
      { from: 'read', fromPort: 'out', to: 'clear' },
    ],
  });
  const moving = chain(
    [
      node('manual', 'manual'),
      assign('first', '"처음"'),
      node('move', 'move', { folder: output }),
      assign('second', '"다음"'),
    ],
    TEXT,
  );

  await runPipeline(looped, source, [root], log);
  await runPipeline(moving, source, [root], log);
  mkdirSync(output);
  await retryRun(2, moving, [root], log);

  const limited = log.stepsWithValues(1);
  const retried = log.stepsWithValues(2).map((step) => step.variables?.[0].value);
  const changes = limited.flatMap((step) => step.variables ?? []);
  const total = changes.reduce((sum, { name, value }) => sum + name.length + value.length, 0);

  log.close();

  assert.ok(total <= 200_000, String(total));
  assert.equal(limited.filter((step) => step.variablesOmitted).length, 1);
  assert.deepEqual(retried, ['처음', undefined, undefined, '다음']);
});

test('값을 저장하지 못해도 파일 작업과 되돌리기는 그대로다', async (context) => {
  const { root, source, database } = setup(context);
  const output = join(root, 'out');

  mkdirSync(output);
  openRunLog(database).close();

  const db = new DatabaseSync(database);

  db.exec("CREATE TRIGGER refuse BEFORE INSERT ON step_values BEGIN SELECT RAISE(ABORT, 'x'); END");
  db.close();

  const log = openRunLog(database);
  const pipeline = chain(
    [node('manual', 'manual'), assign('set', '"값"'), node('move', 'move', { folder: output })],
    TEXT,
  );

  const result = await runPipeline(pipeline, source, [root], log);
  const moved = existsSync(join(output, 'sample.txt'));
  const saved = log.stepsWithValues(1).map((step) => step.variables);

  await undoRun(1, [root], log, async () => undefined);

  log.close();

  assert.equal(result.status, 'succeeded');
  assert.ok(moved);
  assert.deepEqual(saved, [undefined, undefined]);
  assert.ok(existsSync(source));
});

test('기존 로그에는 표만 더하고 형식 버전과 기존 표는 그대로다', (context) => {
  const { database } = setup(context);
  const schemaOf = () => {
    const db = new DatabaseSync(database);
    const version = db.prepare('PRAGMA user_version').get()?.user_version;
    const rows = db
      .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name <> 'step_values'")
      .all();

    db.close();

    return { version, rows };
  };

  openRunLog(database).close();

  const db = new DatabaseSync(database);

  db.exec('DROP TABLE step_values');
  db.close();

  const before = schemaOf();

  openRunLog(database).close();

  assert.equal(before.version, 5);
  assert.deepEqual(schemaOf(), before);
});

test('터미널의 실행 기록에는 저장한 값이 나오지 않는다', async (context) => {
  const { root, source, database } = setup(context);
  const log = openRunLog(database);
  const pipeline = chain([node('manual', 'manual'), assign('set', '"비밀" + "표식"')], TEXT);

  await runPipeline(pipeline, source, [root], log);
  log.close();

  const printed = context.mock.method(console, 'log', () => undefined);

  historyCli({ command: 'history', databasePath: database });

  const output = JSON.stringify(printed.mock.calls.map((call) => call.arguments));

  assert.match(output, /values/);
  assert.doesNotMatch(output, /비밀표식/);
});

function sizeOfValues(steps: StepValues[]): number {
  const changes = steps.flatMap((step) => step.variables ?? []);

  return changes.reduce((sum, { name, value }) => sum + name.length + value.length, 0);
}

function longAssign(index: number) {
  const letter = index % 2 === 0 ? 'a' : 'b';

  const half = `padStart("", 1000, "${letter}")`;

  return assign(`set${index}`, `${half} + ${half}`);
}

test('상한을 거의 채우고 실패한 실행을 재시도해도 누적 상한을 지킨다', async (context) => {
  const { root, source, database } = setup(context);
  const log = openRunLog(database);
  const output = join(root, 'out');
  const before = Array.from({ length: 99 }, (_, index) => longAssign(index));
  const after = Array.from({ length: 3 }, (_, index) => longAssign(index + 99));
  const move = node('move', 'move', { folder: output });
  const pipeline = chain([node('manual', 'manual'), ...before, move, ...after], TEXT);

  const failed = await runPipeline(pipeline, source, [root], log);
  const filled = sizeOfValues(log.stepsWithValues(1));

  mkdirSync(output);

  const retried = await retryRun(1, pipeline, [root], log);
  const steps = log.stepsWithValues(1);

  log.close();

  assert.equal(failed.status, 'failed');
  assert.equal(retried.status, 'succeeded');
  assert.ok(filled > 198_000 && filled <= 200_000, String(filled));
  assert.equal(sizeOfValues(steps), filled);
  assert.equal(steps.filter((step) => step.variablesOmitted).length, 1);
});

test('error 연결 없이 실패한 단계에도 그때까지 바뀐 값이 남는다', async (context) => {
  const { root, source, database } = setup(context, onePagePdf('one'));
  const log = openRunLog(database);
  const variables = { ...TEXT, count: { type: 'text', initial: '' } };
  const read = node('pdf', 'pdf', { into: 'text', pageCountInto: 'count' });
  const pipeline = chain([node('manual', 'manual'), read], variables);
  const sample = join(root, 'sample.pdf');

  renameSync(source, sample);

  const result = await runPipeline(pipeline, sample, [root], log);
  const [step] = log.stepsWithValues(1);

  log.close();

  assert.equal(result.status, 'failed');
  assert.equal(step.status, 'failed');
  assert.deepEqual(
    step.variables?.map((change) => change.name),
    ['text'],
  );
});

test('실행이 있는 기존 로그를 열면 값 없이 읽힌다', async (context) => {
  const { root, source, database } = setup(context);
  const pipeline = chain([node('manual', 'manual'), assign('set', '"값"')], TEXT);
  const first = openRunLog(database);

  await runPipeline(pipeline, source, [root], first);
  first.close();

  const db = new DatabaseSync(database);

  db.exec('DROP TABLE step_values');
  db.close();

  const log = openRunLog(database);
  const steps = log.stepsWithValues(1);
  const status = log.findRun(1)?.status;

  log.close();

  assert.equal(status, 'succeeded');
  assert.equal(steps.length, 1);
  assert.equal(steps[0].variables, undefined);
});

for (const damaged of ['{', '5', '[null]']) {
  test(`저장 값이 ${damaged}로 손상돼도 재시도, 결과 찾기, 되돌리기가 된다`, async (context) => {
    const { root, source, database } = setup(context);
    const output = join(root, 'out');
    const pipeline = chain(
      [node('manual', 'manual'), assign('set', '"값"'), node('move', 'move', { folder: output })],
      TEXT,
    );
    const first = openRunLog(database);

    await runPipeline(pipeline, source, [root], first);
    first.close();

    const db = new DatabaseSync(database);

    db.prepare('UPDATE step_values SET variables = ?').run(damaged);
    db.close();
    mkdirSync(output);

    const log = openRunLog(database);
    const retried = await retryRun(1, pipeline, [root], log);
    const located = await locateResult(1, log);
    const shown = log.stepsWithValues(1).map((step) => step.variables);

    await undoRun(1, [root], log, async () => undefined);
    log.close();

    assert.equal(retried.status, 'succeeded');
    assert.equal(located, join(output, 'sample.txt'));
    assert.deepEqual(shown, [undefined, undefined, undefined]);
    assert.ok(existsSync(source));
  });
}
