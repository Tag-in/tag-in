import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { parsePipeline } from '../src/main/engine/pipeline/index.ts';
import { previewPipeline } from '../src/main/engine/preview/index.ts';
import { listCandidates } from '../src/main/engine/watcher/index.ts';

function node(id: string, type: string, options: Record<string, unknown> = {}) {
  return { id, type, options, position: { x: 0, y: 0 } };
}

function folderFor(context: TestContext): string {
  const root = mkdtempSync(join(tmpdir(), 'tag-in-order-'));

  context.after(() => rmSync(root, { recursive: true, force: true }));

  return root;
}

test('범위 반복은 세 값을 모두 계산한 뒤 숫자인지 검사한다', async (context) => {
  const root = folderFor(context);
  const source = join(root, 'sample.txt');

  writeFileSync(source, 'a');

  const range = {
    source: 'range',
    from: '["a"][0]',
    to: '1 / 0',
    itemName: 'item',
    indexName: 'at',
  };
  const pipeline = parsePipeline({
    schemaVersion: 1,
    id: 'order',
    name: '순서 시험',
    nodes: [node('manual', 'manual'), node('each', 'forEach', range)],
    edges: [{ from: 'manual', fromPort: 'out', to: 'each' }],
  });

  const [preview] = await previewPipeline(pipeline, [source], [root]);

  assert.match(preview.error ?? '', /끝값의 식을 계산하지 못했습니다/);
});

test('후보 목록은 폴더를 읽는 순서대로 하위 폴더를 먼저 내려간다', async (context) => {
  const root = folderFor(context);

  mkdirSync(join(root, 'a'));
  writeFileSync(join(root, 'a.txt'), 'a');
  writeFileSync(join(root, 'a', 'z.txt'), 'z');

  const files = await listCandidates(root, { depth: 1, destinations: [] });

  assert.deepEqual(files, [join(root, 'a', 'z.txt'), join(root, 'a.txt')]);
});
