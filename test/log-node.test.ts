import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { parsePipeline } from '../src/main/engine/pipeline/index.ts';
import { previewPipeline } from '../src/main/engine/preview/index.ts';
import { openRunLog } from '../src/main/engine/run-log/index.ts';
import { runPipeline } from '../src/main/engine/runner/index.ts';

function pipelineOf(message: string) {
  const position = { x: 0, y: 0 };
  const nodes = [
    { id: 'manual', type: 'manual', options: {}, position },
    { id: 'log', type: 'log', options: { message }, position },
  ];
  const edges = [{ from: 'manual', fromPort: 'out', to: 'log' }];

  return parsePipeline({ schemaVersion: 1, id: 'pipeline', name: '시험', nodes, edges });
}

function setup(context: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'tag-in-log-'));
  const source = join(root, 'sample.txt');

  writeFileSync(source, 'sample');
  context.after(() => rmSync(root, { recursive: true, force: true }));

  return { root, source };
}

test('모르는 변수가 든 문구는 읽을 때 차단한다', () => {
  assert.throws(() => pipelineOf('${unknown}'), /모르는 변수/);
});

test('단계에 문구를 남기고 파일은 바꾸지 않는다', async (context) => {
  const { root, source } = setup(context);
  const log = openRunLog(join(root, 'log.db'));

  await runPipeline(pipelineOf('${name} 확인'), source, [root], log);

  const [step] = log.stepsOf(1);
  const [run] = log.listRuns(1);

  assert.equal(step.message, 'sample 확인');
  assert.equal(step.error, undefined);
  assert.equal(step.to, undefined);
  assert.equal(run.isUnchanged, true);
  assert.equal(readFileSync(source, 'utf8'), 'sample');

  log.close();
});

test('미리보기는 파일을 만들지 않고 단계만 보여 준다', async (context) => {
  const { root, source } = setup(context);
  const [preview] = await previewPipeline(pipelineOf('${name} 확인'), [source], [root]);

  assert.equal(preview.error, undefined);
  assert.deepEqual(preview.steps, [{ operation: 'log', to: source }]);
  assert.deepEqual(readdirSync(root), ['sample.txt']);
});
