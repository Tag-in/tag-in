import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { collectFiles, describeSkipped } from '../src/main/engine/manual/index.ts';
import { createMonitor } from '../src/main/engine/monitor/index.ts';
import { parsePipeline } from '../src/main/engine/pipeline/index.ts';
import { openRunLog } from '../src/main/engine/run-log/index.ts';
import {
  failureLabel,
  markSeen,
  readSeenAt,
} from '../src/renderer/features/shell/failure-count.ts';
import { queuedNotice } from '../src/renderer/lib/notice.ts';

const base = realpathSync.native(mkdtempSync(join(tmpdir(), 'tag-in-feedback-')));

after(() => rmSync(base, { recursive: true, force: true }));

function memoryStore() {
  const values = new Map<string, string>();

  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

test('건너뛴 파일이 있으면 오류 문구에 넣은 개수를 담는다', async () => {
  const folder = join(base, 'skipped');

  mkdirSync(folder);
  writeFileSync(join(folder, 'a.txt'), 'a');
  writeFileSync(join(folder, 'b.part'), 'b');

  const collected = await collectFiles([join(folder, 'a.txt'), join(folder, 'b.part')], [folder]);
  const message = describeSkipped(collected.files.length, collected.skipped);

  assert.match(message, /^파일 1개를 대기열에 넣었습니다\. 1개는 실행하지 않았습니다: b\.part/);
});

test('대기 중인 파일을 다시 넣으면 개수에서 뺀다', async () => {
  const input = join(base, 'input');
  const data = join(base, 'data');

  mkdirSync(input);
  mkdirSync(data);

  const source = join(input, 'a.txt');

  writeFileSync(source, 'a');

  const position = { x: 0, y: 0 };
  const output = join(base, 'output');

  mkdirSync(output);

  const pipeline = parsePipeline({
    schemaVersion: 1,
    id: 'feedback',
    name: '개수',
    nodes: [
      { id: 'watch', type: 'watch', options: { folder: input }, position },
      { id: 'copy', type: 'copy', options: { folder: output }, position },
    ],
    edges: [{ from: 'watch', fromPort: 'out', to: 'copy' }],
  });
  const log = openRunLog(join(data, 'logs.db'));
  const monitor = createMonitor({ log, dataDir: data, trash: async () => undefined });

  await monitor.sync([], [base]);

  const count = await monitor.run(pipeline, [source, source, source]);

  await monitor.stop();
  log.close();

  assert.equal(count, 2);
});

test('넣은 개수를 안내 문구로 바꾼다', () => {
  assert.equal(queuedNotice(undefined), undefined);
  assert.equal(queuedNotice(0), '대기열에 새로 넣은 파일이 없습니다.');
  assert.equal(queuedNotice(3), '파일 3개를 대기열에 넣었습니다.');
});

test('실패 개수의 기준 시각은 처음에는 지금이고 열람하면 바뀐다', () => {
  const store = memoryStore();
  const first = new Date('2026-01-01T00:00:00.000Z');
  const later = new Date('2026-02-01T00:00:00.000Z');

  assert.equal(readSeenAt(store, first), first.toISOString());
  assert.equal(readSeenAt(store, later), first.toISOString());

  markSeen(store, later);

  assert.equal(readSeenAt(store, first), later.toISOString());
});

test('실패가 100개 이상이면 99+로 보인다', () => {
  assert.equal(failureLabel(99), '99');
  assert.equal(failureLabel(100), '99+');
});
