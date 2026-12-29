import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { nodeReadsContent } from '../src/main/app/content-reads.ts';
import { parsePipeline } from '../src/main/engine/pipeline/index.ts';
import { previewPipeline } from '../src/main/engine/preview/index.ts';
import { openRunLog } from '../src/main/engine/run-log/index.ts';
import { retryRun, runPipeline } from '../src/main/engine/runner/index.ts';

const base = mkdtempSync(join(tmpdir(), 'tag-in-record-'));

after(() => {
  rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

function node(id: string, type: string, options: Record<string, unknown> = {}) {
  return { id, type, options, position: { x: 0, y: 0 } };
}

function setup() {
  const root = mkdtempSync(join(base, 'case-'));
  const input = join(root, 'in');
  const output = join(root, 'out');
  const data = join(root, 'data');

  for (const folder of [input, output, data]) {
    mkdirSync(folder);
  }

  return { root, input, output, log: openRunLog(join(data, 'logs.db')) };
}

function extractThen(
  input: string,
  extract: Record<string, unknown>,
  action: ReturnType<typeof node>,
) {
  return parsePipeline({
    schemaVersion: 1,
    id: 'p',
    name: 'test',
    nodes: [node('watch', 'watch', { folder: input }), node('e', 'extract', extract), action],
    edges: [
      { from: 'watch', fromPort: 'out', to: 'e' },
      { from: 'e', fromPort: 'found', to: action.id },
    ],
  });
}

const receipt = {
  source: 'content',
  pattern: '날짜: (?<날짜>.+)\\n금액: (?<금액>.+)',
};

const content = '날짜: 2026/01/05\n금액: -1,000\n';

function recordOf(output: string, extra: object = {}) {
  const options = {
    folder: output,
    name: '목록',
    columns: [],
    extraColumns: [
      { header: '날짜', value: '${날짜}' },
      { header: '금액', value: '${금액}' },
      { header: '메모', value: '=${upper(name)}' },
    ],
    ...extra,
  };

  return node('a', 'appendRecord', options);
}

test('원문 유지를 켠 값은 추가 열에 원래 모양으로 남고, 끄면 경로 문자를 바꾼다', async () => {
  const { root, input, output, log } = setup();
  const source = join(input, 'a.txt');
  const target = join(output, '목록.csv');
  const header = String.fromCharCode(0xfeff) + '날짜,금액,메모\r\n';

  writeFileSync(source, content);

  const kept = extractThen(input, { ...receipt, keepRaw: true }, recordOf(output));
  const [preview] = await previewPipeline(kept, [source], [root]);

  assert.equal(preview.steps.at(-1)?.message, '날짜: 2026/01/05, 금액: -1,000, 메모: =A');

  await runPipeline(kept, source, [root], log);

  assert.equal(readFileSync(target, 'utf8'), header + '2026/01/05,"-1,000",\'=A\r\n');

  rmSync(target);
  await runPipeline(extractThen(input, receipt, recordOf(output)), source, [root], log);

  assert.equal(readFileSync(target, 'utf8'), header + '2026_01_05,"-1,000",\'=A\r\n');

  log.close();
});

test('원문 유지를 켠 값도 하위 폴더와 파일 이름에서 폴더를 벗어나지 않는다', async () => {
  const { root, input, output, log } = setup();
  const extract = { source: 'content', pattern: '거래처: (?<거래처>.+)', keepRaw: true };
  const source = join(input, 'a.txt');

  writeFileSync(source, '거래처: ../../위험\n');

  for (const subfolder of ['__{거래처}', '__{upper(거래처)}']) {
    const copy = node('m', 'copy', { folder: output, subfolder: subfolder.replace('__', '$') });

    await runPipeline(extractThen(input, extract, copy), source, [root], log);

    assert.ok(existsSync(join(output, '.._.._위험', 'a.txt')));
  }

  const rename = node('r', 'rename', { template: '__{거래처}'.replace('__', '$') });

  await runPipeline(extractThen(input, extract, rename), source, [root], log);

  assert.ok(existsSync(join(input, '.._.._위험.txt')));

  log.close();
});

test('원문 유지를 켠 값은 명령 인자에서 경로 문자를 바꾸고, 변수로 옮겨도 원문이 들어가지 않는다', async () => {
  const { root, input, output, log } = setup();
  const extract = { source: 'content', pattern: '거래처: (?<거래처>.+)', keepRaw: true };
  const source = join(input, 'a.txt');
  const commandOf = (args: string) => {
    return node('c', 'command', { program: 'tool', arguments: args, folder: output });
  };

  writeFileSync(source, '거래처: ../../위험\n');

  const direct = extractThen(input, extract, commandOf('${outputDir}/${거래처}'));
  const [preview] = await previewPipeline(direct, [source], [root]);

  assert.deepEqual(preview.steps.at(-1)?.arguments, [`${output}/.._.._위험`]);

  const copied = parsePipeline({
    schemaVersion: 1,
    id: 'p',
    name: 'test',
    variables: { 옮긴값: { type: 'text', initial: '' } },
    nodes: [
      node('watch', 'watch', { folder: input }),
      node('e', 'extract', extract),
      node('s', 'set', { name: '옮긴값', operation: 'assign', value: '거래처' }),
      commandOf('${outputDir}/${옮긴값}'),
    ],
    edges: [
      { from: 'watch', fromPort: 'out', to: 'e' },
      { from: 'e', fromPort: 'found', to: 's' },
      { from: 's', fromPort: 'out', to: 'c' },
    ],
  });
  const [blocked] = await previewPipeline(copied, [source], [root]);

  assert.match(String(blocked.error), /값이 없습니다/);

  log.close();
});

test('추가 열의 기록이 실패하면 재시도에서 같은 값을 만든다', async () => {
  const { root, input, output, log } = setup();
  const source = join(input, 'a.txt');
  const target = join(output, '목록.csv');
  const pipeline = extractThen(input, { ...receipt, keepRaw: true }, recordOf(output));

  writeFileSync(source, content);
  writeFileSync(target, '다른 머리글\r\n');

  const failed = await runPipeline(pipeline, source, [root], log);

  assert.equal(failed.status, 'failed');

  rmSync(target);

  const [run] = log.listRuns(1);

  await retryRun(run.id, pipeline, [root], log);

  assert.match(readFileSync(target, 'utf8'), /2026\/01\/05,"-1,000",'=A/);

  log.close();
});

test('추가 열은 머리글, 식, 변수 이름을 저장할 때 검사한다', () => {
  const parse = (extra: object) => {
    return () => extractThen('/in', receipt, recordOf('/out', extra));
  };
  const columns = (header: string, value: string) => ({ extraColumns: [{ header, value }] });

  assert.doesNotThrow(parse({}));
  assert.throws(parse(columns('', 'a')), /extraColumns/);
  assert.throws(parse(columns('값', '__{없는값}'.replace('__', '$'))), /모르는 변수/);
  assert.throws(parse(columns('값', '__{1 +}'.replace('__', '$'))), /extraColumns|식/);
  assert.throws(parse({ columns: ['name'], ...columns('이름', 'a') }), /겹칩니다/);
  assert.throws(parse({ extraColumns: [] }), /하나는/);
});

test('추가 열이 사진 변수를 쓰면 파일 내용을 읽는 노드다', () => {
  const reading = (value: string) => {
    return nodeReadsContent(recordOf('/out', { extraColumns: [{ header: '값', value }] }));
  };

  assert.equal(reading('__{name}'.replace('__', '$')), false);
  assert.equal(reading('__{takenYear}'.replace('__', '$')), true);
});
