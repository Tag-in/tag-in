import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { parsePipeline } from '../src/main/engine/pipeline/index.ts';
import { openRunLog } from '../src/main/engine/run-log/index.ts';
import { runPipeline } from '../src/main/engine/runner/index.ts';

const NOTE = '내용의 앞 64KB만 확인했습니다';

async function extractStep(context: TestContext, content: string) {
  const root = mkdtempSync(join(tmpdir(), 'tag-in-extract-'));
  const source = join(root, 'sample.txt');
  const log = openRunLog(join(root, 'log.db'));
  const position = { x: 0, y: 0 };
  const options = { source: 'content', pattern: '번호 (?<번호>\\d+)' };
  const nodes = [
    { id: 'manual', type: 'manual', options: {}, position },
    { id: 'extract', type: 'extract', options, position },
  ];
  const edges = [{ from: 'manual', fromPort: 'out', to: 'extract' }];
  const pipeline = parsePipeline({
    schemaVersion: 1,
    id: 'pipeline',
    name: '시험',
    nodes,
    edges,
  });

  writeFileSync(source, content);
  context.after(() => {
    log.close();
    rmSync(root, { recursive: true, force: true });
  });

  await runPipeline(pipeline, source, [root], log);

  const [step] = log.stepsOf(1);

  return step;
}

test('잘린 내용은 값을 찾았든 못 찾았든 단계에 안내를 남긴다', async (context) => {
  const filler = 'a'.repeat(64 * 1024);
  const found = await extractStep(context, `번호 1${filler}`);
  const missing = await extractStep(context, `${filler}번호 1`);
  const short = await extractStep(context, '번호 1');

  assert.equal(found.operation, 'condition-found');
  assert.equal(found.message, NOTE);
  assert.equal(found.error, undefined);
  assert.equal(missing.operation, 'condition-missing');
  assert.equal(missing.message, NOTE);
  assert.equal(short.message, undefined);
});
