import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import sharp from 'sharp';
import { ZipFile } from 'yazl';
import { openArchive, planReplaceName } from '../src/main/engine/actions/index.ts';
import { chooseExtractBranch, evaluate, type Rule } from '../src/main/engine/condition/index.ts';
import { readPhoto } from '../src/main/engine/content/index.ts';
import { limitRegex } from '../src/main/engine/regex/index.ts';
import { render } from '../src/main/engine/template/index.ts';
import { wildcardPattern } from '../src/shared/condition/index.ts';

const base = mkdtempSync(join(tmpdir(), 'tag-in-hostile-'));

after(() => rmSync(base, { recursive: true, force: true }));

const SLOW_PATTERN = '^(a+)+$';
const SLOW_STEM = `${'a'.repeat(40)}!`;
const TIMEOUT = /오래 걸려/;

const END_RECORD = 0x06054b50;

async function zipBytes(): Promise<Buffer> {
  const zip = new ZipFile();
  const chunks: Buffer[] = [];

  zip.addBuffer(Buffer.from('내용'), '파일.txt');
  zip.outputStream.on('data', (chunk: Buffer) => chunks.push(chunk));
  zip.end();

  await once(zip.outputStream, 'end');

  return Buffer.concat(chunks);
}

function endRecordOf(bytes: Buffer): number {
  const signature = Buffer.alloc(4);

  signature.writeUInt32LE(END_RECORD);

  return bytes.lastIndexOf(signature);
}

test('목록 크기를 속인 ZIP을 열어도 프로세스가 죽지 않는다', async () => {
  const bytes = await zipBytes();
  const record = endRecordOf(bytes);

  for (const [index, size] of [0x7fffffff, 0x80000000, 0x90000000, 0xfffffffe].entries()) {
    const damaged = Buffer.from(bytes);
    const path = join(base, `size-${index}.zip`);

    damaged.writeUInt32LE(size, record + 12);
    writeFileSync(path, damaged);

    const archive = await openArchive(path).catch((error: Error) => error);

    if (!(archive instanceof Error)) {
      await archive.close();
    }
  }
});

test('잘리거나 빈 ZIP은 오류로 알린다', async () => {
  const bytes = await zipBytes();

  for (const [index, damaged] of [bytes.subarray(0, 40), Buffer.alloc(0)].entries()) {
    const path = join(base, `cut-${index}.zip`);

    writeFileSync(path, damaged);

    await assert.rejects(openArchive(path), /ZIP을 읽지 못했습니다/);
  }
});

test('손상된 사진을 읽어도 파일을 열어 두지 않는다', async () => {
  const warnings: string[] = [];
  const remember = (warning: Error) => warnings.push(warning.message);
  const create = { width: 40, height: 30, channels: 3, background: 'red' } as const;
  const exif = { IFD0: { Make: 'M', Model: 'X' } };
  const photo = await sharp({ create }).withExif(exif).jpeg().toBuffer();
  const tiff = await sharp({ create }).withExif(exif).tiff().toBuffer();

  setFlagsFromString('--expose-gc');

  const collect = runInNewContext('gc') as () => void;

  process.on('warning', remember);

  for (const [extension, bytes] of Object.entries({ jpg: photo, tif: tiff })) {
    for (let length = 0; length < 200; length += 4) {
      const path = join(base, `${length}.${extension}`);

      writeFileSync(path, bytes.subarray(0, length));
      await readPhoto(path, extension);
    }
  }

  for (let turn = 0; turn < 5; turn += 1) {
    collect();
    await nextTurn();
  }

  process.off('warning', remember);

  assert.deepEqual(warnings, []);
});

test('오래 걸리는 정규식은 멈추고 원래 오류와 값은 그대로 둔다', () => {
  assert.throws(() => limitRegex(() => /^(a+)+$/u.test(SLOW_STEM), 50), TIMEOUT);
  assert.equal(
    limitRegex(() => 'ok'),
    'ok',
  );
  assert.throws(
    () =>
      limitRegex(() => {
        throw new TypeError('원래 오류');
      }),
    TypeError,
  );
});

const facts = {
  name: `${SLOW_STEM}.txt`,
  extension: 'txt',
  kind: '문서',
  folder: '',
  size: 1,
  createdAt: new Date(),
  modifiedAt: new Date(),
} as Parameters<typeof evaluate>[1];

const SLOW_RULES: Rule[] = [
  { op: 'match', field: 'name', cmp: 'regex', value: SLOW_PATTERN },
  { op: 'expression', source: `name matches /${SLOW_PATTERN}/` },
];

for (const rule of SLOW_RULES) {
  test(`조건의 느린 정규식은 앱을 멈추지 않는다 (${rule.op})`, { timeout: 20_000 }, () => {
    assert.throws(() => evaluate(rule, facts), TIMEOUT);
  });
}

test('이름 바꾸기, 값 추출, 식의 느린 정규식은 앱을 멈추지 않는다', async () => {
  const path = join(base, `${SLOW_STEM}.txt`);
  const options = { source: 'name', pattern: '^(?<값>(a+)+)$' };
  const node = { id: 'x', type: 'extract', options, position: { x: 0, y: 0 } };

  assert.throws(() => planReplaceName(path, { find: SLOW_PATTERN, regex: true }), TIMEOUT);
  await assert.rejects(
    chooseExtractBranch(node as Parameters<typeof chooseExtractBranch>[0], path),
    TIMEOUT,
  );

  const values = {} as Parameters<typeof render>[1];
  const calls = [`matches("${SLOW_STEM}", "${SLOW_PATTERN}")`];

  calls.push(`regexReplace("${SLOW_STEM}", "${SLOW_PATTERN}", "")`);

  for (const call of calls) {
    assert.throws(() => render(`\${${call}}`, values), TIMEOUT);
  }
});

test('별표가 많은 와일드카드도 바로 끝난다', () => {
  const pattern = wildcardPattern(`${'*a'.repeat(50)}z`);
  const started = performance.now();

  assert.equal(pattern.test('a'.repeat(250)), false);
  assert.ok(performance.now() - started < 500);
});

function plainWildcard(value: string): RegExp {
  const literal = value.replace(/[\\^$.+()[\]{}|]/g, '\\$&');

  return new RegExp(`^${literal.replaceAll('*', '.*').replaceAll('?', '.')}$`, 'ius');
}

test('와일드카드 결과는 단순한 변환과 같다', () => {
  const alphabet = ['a', 'B', '1', '*', '?', '가', '.', '('];
  const letters = ['a', 'b', '1', '가', '.', '('];
  let seed = 7;

  function pick(items: readonly string[], count: number): string {
    return Array.from({ length: count }, () => {
      seed = (Math.imul(seed, 48271) >>> 0) % 2147483647;

      return items[seed % items.length];
    }).join('');
  }

  for (let round = 0; round < 20_000; round += 1) {
    const pattern = pick(alphabet, 1 + (round % 7));
    const text = pick(letters, round % 9);
    const expected = plainWildcard(pattern).test(text);

    assert.equal(wildcardPattern(pattern).test(text), expected, `${pattern} / ${text}`);
  }
});
