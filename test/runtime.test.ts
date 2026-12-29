import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { applyRuntimeFile, openLibrary } from '../src/main/engine/library/index.ts';
import { applyRuntime, currentRuntime, RUNTIME } from '../src/main/engine/runtime/index.ts';
import { retry } from '../src/main/engine/safe-fs/retry.ts';
import { isSystemFile } from '../src/main/engine/watcher/index.ts';
import { isTemporaryFile } from '../src/main/engine/watcher/temporary-file.ts';
import { DEFAULT_RUNTIME } from '../src/shared/runtime/index.ts';
import { DEFAULT_KIND_EXTENSIONS } from '../src/shared/template/index.ts';
import { readFacts } from '../src/main/engine/condition/facts.ts';
import { fileValues } from '../src/main/engine/template/values.ts';

afterEach(() => {
  applyRuntime(DEFAULT_RUNTIME);
});

async function openIn(directory: string) {
  return openLibrary({ dataDir: directory, trash: async () => undefined });
}

test('기본 설정은 지금까지 고정돼 있던 값과 같다', () => {
  assert.deepEqual(DEFAULT_RUNTIME, {
    stableMs: 2000,
    extraTemporaryExtensions: [],
    extraIgnoredNames: [],
    runLimit: 1000,
    heavyLimit: 1,
    lockRetries: 5,
    zipEntryLimit: 10_000,
    zipSizeLimitGb: 4,
    previewLimit: 100,
    gateFailBlock: 90,
    gateFailWarn: 30,
    gateTrashBlock: 90,
    gateTrashWarn: 50,
    gateUnchangedWarn: 80,
    gateCollisionWarn: 30,
    gateSeconds: 5,
    kindExtensions: DEFAULT_KIND_EXTENSIONS,
  });
});

test('범위를 벗어나거나 형식이 틀린 값은 거부하고 목록 항목은 소문자로 맞춘다', () => {
  assert.equal(RUNTIME.safeParse({ ...DEFAULT_RUNTIME, stableMs: 100 }).success, false);
  assert.equal(RUNTIME.safeParse({ ...DEFAULT_RUNTIME, lockRetries: 1.5 }).success, false);
  assert.equal(
    RUNTIME.safeParse({ ...DEFAULT_RUNTIME, extraTemporaryExtensions: ['bak'] }).success,
    false,
  );
  assert.equal(
    RUNTIME.safeParse({ ...DEFAULT_RUNTIME, extraIgnoredNames: ['a/b'] }).success,
    false,
  );

  const parsed = RUNTIME.parse({
    ...DEFAULT_RUNTIME,
    extraTemporaryExtensions: [' .BAK '],
    extraIgnoredNames: ['Notes.TXT'],
  });

  assert.deepEqual(parsed.extraTemporaryExtensions, ['.bak']);
  assert.deepEqual(parsed.extraIgnoredNames, ['notes.txt']);
});

test('추가한 확장자와 이름은 내장 목록에 더해서 제외한다', () => {
  assert.equal(isTemporaryFile('a.bak'), false);
  assert.equal(isSystemFile('Notes.txt'), false);

  applyRuntime({
    ...DEFAULT_RUNTIME,
    extraTemporaryExtensions: ['.bak'],
    extraIgnoredNames: ['notes.txt'],
  });

  assert.equal(isTemporaryFile('A.BAK'), true);
  assert.equal(isTemporaryFile('a.part'), true);
  assert.equal(isSystemFile('Notes.txt'), true);
  assert.equal(isSystemFile('.DS_Store'), true);
});

test('잠금 재시도 횟수만큼만 다시 시도한다', async () => {
  let attempts = 0;

  applyRuntime({ ...DEFAULT_RUNTIME, lockRetries: 2 });

  const failure = Object.assign(new Error('busy'), { code: 'EBUSY' });

  await assert.rejects(
    retry(async () => {
      attempts += 1;

      throw failure;
    }),
  );

  assert.equal(attempts, 3);
});

test('설정을 저장하면 엔진이 바로 쓰고 다시 열어도 남으며 기본값으로 되돌릴 수 있다', async (context) => {
  const directory = await mkdtemp(join(tmpdir(), 'runtime-'));

  context.after(() => rm(directory, { recursive: true, force: true }));

  const library = await openIn(directory);

  await library.changePreferences({ execution: { stableMs: 5000 } });
  await library.changePreferences({ execution: { extraIgnoredNames: ['notes.txt'] } });

  assert.equal(currentRuntime().stableMs, 5000);
  assert.deepEqual(currentRuntime().extraIgnoredNames, ['notes.txt']);

  applyRuntime(DEFAULT_RUNTIME);
  await openIn(directory);

  assert.equal(currentRuntime().stableMs, 5000);

  await library.changePreferences({ execution: { ...DEFAULT_RUNTIME } });

  assert.deepEqual(currentRuntime(), DEFAULT_RUNTIME);
});

test('터미널 실행은 설정 파일의 값을 읽고 파일이 없으면 기본값을 쓴다', async (context) => {
  const directory = await mkdtemp(join(tmpdir(), 'runtime-file-'));
  const path = join(directory, 'preferences.json');

  context.after(() => rm(directory, { recursive: true, force: true }));

  await applyRuntimeFile(path);

  assert.deepEqual(currentRuntime(), DEFAULT_RUNTIME);

  await writeFile(path, JSON.stringify({ schemaVersion: 1, execution: { runLimit: 7 } }));
  await applyRuntimeFile(path);

  assert.equal(currentRuntime().runLimit, 7);
  assert.equal(currentRuntime().stableMs, 2000);
});

test('바꾼 확장자 목록으로 ${kind}와 종류 조건을 판정한다', async (context) => {
  const directory = await mkdtemp(join(tmpdir(), 'runtime-kind-'));
  const path = join(directory, 'clip.gif');

  context.after(async () => {
    applyRuntime(DEFAULT_RUNTIME);
    await rm(directory, { recursive: true, force: true });
  });

  await writeFile(path, 'gif');

  const kindExtensions = {
    ...DEFAULT_KIND_EXTENSIONS,
    이미지: ['jpg'],
    동영상: ['gif'],
  };

  applyRuntime({ ...DEFAULT_RUNTIME, kindExtensions });

  const values = await fileValues(path);
  const facts = await readFacts(path, directory);

  assert.equal(values.kind, '동영상');
  assert.equal(facts.kind, '동영상');
});

test('확장자는 앞의 점과 대문자를 정리하고 중복과 잘못된 값은 거부한다', () => {
  const parse = (images: string[]) => {
    const kindExtensions = { ...DEFAULT_KIND_EXTENSIONS, 이미지: images };

    return RUNTIME.partial().safeParse({ kindExtensions });
  };

  assert.deepEqual(parse([' .RAW ']).data?.kindExtensions?.이미지, ['raw']);

  for (const images of [['mp4'], ['raw', '.RAW'], ['tar.gz'], ['a b'], ['a/b'], ['']]) {
    assert.equal(parse(images).success, false, images.join());
  }

  const many = Array.from({ length: 101 }, (_, index) => `x${index}`);

  assert.equal(parse(many).success, false);
});
