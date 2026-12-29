import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { nodeReadsContent } from '../src/main/app/content-reads.ts';
import { judge, measure } from '../src/main/engine/gate/index.ts';
import { parsePipeline } from '../src/main/engine/pipeline/index.ts';
import { previewPipeline } from '../src/main/engine/preview/index.ts';
import { openRunLog } from '../src/main/engine/run-log/index.ts';
import { retryRun, runPipeline } from '../src/main/engine/runner/index.ts';
import { undoRun } from '../src/main/engine/undo/index.ts';
import { DEFAULT_RUNTIME } from '../src/shared/runtime/index.ts';

type Step = [type: string, options: Record<string, unknown>];

function pipelineOf(steps: Step[], variables: Record<string, unknown> = {}) {
  const position = { x: 0, y: 0 };
  const nodes = [['manual', {}] as Step, ...steps].map(([type, options], index) => {
    return { id: `n${index}`, type, options, position };
  });
  const edges = nodes.slice(1).map((node, index) => {
    return { from: nodes[index].id, fromPort: 'out', to: node.id };
  });

  const pipeline = { schemaVersion: 1, id: 'pipeline', name: '시험', nodes, edges, variables };

  return parsePipeline(pipeline);
}

function setup(context: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'tag-in-write-'));
  const output = join(root, 'out');
  const source = join(root, 'sample.txt');
  const log = openRunLog(join(root, 'log.db'));
  const trashed: string[] = [];

  async function trash(path: string): Promise<void> {
    trashed.push(path);
    rmSync(path);
  }

  mkdirSync(output);
  writeFileSync(source, 'sample');
  context.after(() => {
    log.close();
    rmSync(root, { recursive: true, force: true });
  });

  return { root, output, source, log, trash, trashed };
}

function writing(folder: string, name = '${name}.md', content = '# ${name}\n끝'): Step {
  return ['writeFile', { folder, name, content }];
}

test('식 오류와 모르는 변수와 상위 폴더는 읽을 때 차단한다', () => {
  const invalid: Record<string, unknown>[] = [
    { folder: '/out', name: 'a.txt', content: '${unknown}' },
    { folder: '/out', name: 'a.txt', content: '${1 +}' },
    { folder: '/out', name: '${counter}.txt', content: 'x' },
    { folder: '/out', subfolder: '../up', name: 'a.txt', content: 'x' },
  ];

  for (const options of invalid) {
    assert.throws(() => pipelineOf([['writeFile', options]]));
  }
});

test('덮어쓰지 않고 새 파일을 만들며 현재 파일은 그대로 넘긴다', async (context) => {
  const { root, output, source, log } = setup(context);
  const pipeline = pipelineOf([writing(output), ['log', { message: '${name}.${ext}' }]]);

  writeFileSync(join(output, 'sample.md'), 'old');
  await runPipeline(pipeline, source, [root], log);

  const [written, logged] = log.stepsOf(1);
  const [run] = log.listRuns(1);

  assert.equal(readFileSync(join(output, 'sample.md'), 'utf8'), 'old');
  assert.equal(readFileSync(written.to ?? '', 'utf8'), '# sample\n끝');
  assert.notEqual(written.to, join(output, 'sample.md'));
  assert.equal(logged.message, 'sample.txt');
  assert.equal(run.currentPath, source);
  assert.equal(run.isUnchanged, false);
});

test('BOM을 켜면 한 번만 붙이고 끄면 그대로 쓴다', async (context) => {
  const { root, output, source, log } = setup(context);
  const marked: Step = ['writeFile', { folder: output, name: 'a.csv', content: '가', bom: true }];
  const twice: Step = [
    'writeFile',
    { folder: output, name: 'b.csv', content: '\u{FEFF}가', bom: true },
  ];
  const plain = writing(output, 'c.csv', '가');

  await runPipeline(pipelineOf([marked, twice, plain]), source, [root], log);

  assert.equal(readFileSync(join(output, 'a.csv'), 'utf8'), '\u{FEFF}가');
  assert.equal(readFileSync(join(output, 'b.csv'), 'utf8'), '\u{FEFF}가');
  assert.equal(readFileSync(join(output, 'c.csv'), 'utf8'), '가');
});

test('이름의 경로 구분자로는 폴더를 벗어나지 못한다', async (context) => {
  const { root, output, source, log } = setup(context);

  await runPipeline(pipelineOf([writing(output, '../up.txt')]), source, [root], log);

  assert.deepEqual(readdirSync(output), ['.._up.txt']);
});

test('되돌리면 만든 파일을 휴지통으로 보내고 바뀐 파일은 둔다', async (context) => {
  const { root, output, source, log, trash, trashed } = setup(context);
  const pipeline = pipelineOf([writing(output)]);

  await runPipeline(pipeline, source, [root], log);
  await undoRun(1, [root], log, trash);

  assert.equal(trashed.length, 1);
  assert.deepEqual(readdirSync(output), []);

  await runPipeline(pipeline, source, [root], log);
  writeFileSync(join(output, 'sample.md'), 'edited by user');

  const result = await undoRun(2, [root], log, trash);

  assert.match(result.error ?? '', /바뀌었습니다/);
  assert.equal(trashed.length, 1);
  assert.equal(readFileSync(source, 'utf8'), 'sample');
});

test('뒤 단계가 실패해도 원래 파일로 이어서 재시도한다', async (context) => {
  const { root, output, source, log } = setup(context);
  const later = join(root, 'later');
  const pipeline = pipelineOf([writing(output), ['move', { folder: later }]]);
  const first = await runPipeline(pipeline, source, [root], log);

  assert.equal(first.status, 'failed');
  mkdirSync(later);

  const second = await retryRun(1, pipeline, [root], log);

  assert.equal(second.status, 'succeeded');
  assert.deepEqual(readdirSync(output), ['sample.md']);
  assert.deepEqual(readdirSync(later), ['sample.txt']);
});

test('미리보기는 파일을 만들지 않고 겹치는 이름을 센다', async (context) => {
  const { root, output, source } = setup(context);
  const pipeline = pipelineOf([writing(output), writing(output)]);
  const [preview] = await previewPipeline(pipeline, [source], [root]);

  assert.equal(preview.error, undefined);
  assert.notEqual(preview.steps[0].to, preview.steps[1].to);
  assert.equal(preview.collided, true);
  assert.deepEqual(readdirSync(output), []);
});

test('입력 하나가 결과 파일을 100개 넘게 만들면 차단한다', () => {
  const levels = [100, 101].map((count) => {
    const steps = Array.from({ length: count }, (_, index) => {
      return { operation: 'writeFile', to: `/out/${index}.txt` };
    });
    const metrics = measure([{ source: '/in/a.txt', steps }]);

    return judge({ metrics, timedOut: false }, DEFAULT_RUNTIME).map(({ level }) => level);
  });

  assert.deepEqual(levels, [[], ['block']]);
});

test('사진 정보 변수를 쓰는 내용은 파일 내용을 읽는 것으로 본다', () => {
  const [, plain] = pipelineOf([writing('/out')]).nodes;
  const [, photo] = pipelineOf([writing('/out', 'a.txt', '${takenYear}')]).nodes;

  assert.equal(nodeReadsContent(plain), false);
  assert.equal(nodeReadsContent(photo), true);
});

test('읽은 내용 속의 ${}는 식으로 다시 풀지 않고 그대로 쓴다', async (context) => {
  const { root, output, source, log } = setup(context);
  const steps: Step[] = [
    ['readFile', { source: 'current', into: 'text' }],
    writing(output, 'copy.txt', '${text}'),
  ];
  const pipeline = pipelineOf(steps, { text: { type: 'text', initial: '' } });

  writeFileSync(source, 'a ${name}\nb');

  const [preview] = await previewPipeline(pipeline, [source], [root]);

  await runPipeline(pipeline, source, [root], log);

  assert.equal(preview.error, undefined);
  assert.equal(readFileSync(join(output, 'copy.txt'), 'utf8'), 'a ${name}\nb');
});

test('허용 폴더 밖의 폴더와 링크 하위 폴더에는 만들지 않는다', async (context) => {
  const { root, output, source, log } = setup(context);
  const outside = mkdtempSync(join(tmpdir(), 'tag-in-outside-'));

  context.after(() => rmSync(outside, { recursive: true, force: true }));
  symlinkSync(outside, join(output, 'link'), 'junction');

  const refused: Step[] = [
    writing(outside),
    ['writeFile', { folder: output, subfolder: 'link', name: 'a.txt', content: 'x' }],
    ['writeFile', { folder: output, subfolder: 'link/deep', name: 'a.txt', content: 'x' }],
  ];

  for (const step of refused) {
    const pipeline = pipelineOf([step]);
    const [preview] = await previewPipeline(pipeline, [source], [root]);
    const result = await runPipeline(pipeline, source, [root], log);

    assert.notEqual(preview.error, undefined);
    assert.equal(result.status, 'failed');
    assert.deepEqual(readdirSync(outside), []);
  }
});
