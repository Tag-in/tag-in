import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import sharp from 'sharp';
import { refuseCommand } from '../src/main/engine/actions/index.ts';
import { parsePipeline } from '../src/main/engine/pipeline/index.ts';
import { openRunLog } from '../src/main/engine/run-log/index.ts';
import { runPipeline } from '../src/main/engine/runner/index.ts';
import { PIPELINE_EXAMPLES, runChecks } from '../src/shared/pipeline/index.ts';

function setup(context: TestContext, key: string, folders: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'tag-in-example-'));
  const inbox = join(root, 'inbox');
  const log = openRunLog(join(root, 'log.db'));
  const found = PIPELINE_EXAMPLES.find((candidate) => candidate.key === key);

  assert.ok(found);
  mkdirSync(inbox);
  context.after(() => {
    log.close();
    rmSync(root, { recursive: true, force: true });
  });

  const draft = structuredClone(found.pipeline);

  for (const node of draft.nodes) {
    if ('folder' in node.options) {
      const folder = join(root, folders[node.id] ?? 'inbox');

      mkdirSync(folder, { recursive: true });
      node.options.folder = folder;
    }
  }

  const pipeline = parsePipeline(draft);
  const trashed: string[] = [];

  async function trash(path: string) {
    trashed.push(path);
    await rm(path);
  }

  async function run(name: string) {
    const source = join(inbox, name);
    const result = await runPipeline(pipeline, source, [root], log, trash, refuseCommand);

    assert.equal(result.status, 'succeeded', result.error);
  }

  return { root, inbox, trashed, run };
}

function unicodeMapOf(characters: string): string {
  const entries = [...characters].map((character, index) => {
    const code = (65 + index).toString(16);
    const unicode = character.charCodeAt(0).toString(16).padStart(4, '0');

    return `<${code}> <${unicode}>`;
  });

  return `begincmap 1 begincodespacerange <00> <ff> endcodespacerange ${entries.length} beginbfchar ${entries.join(' ')} endbfchar endcmap`;
}

function pdfOf(word: string, characters = ''): string {
  const stream = `BT /F1 12 Tf 72 720 Td (${word}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica${characters === '' ? '' : ' /ToUnicode 6 0 R'} >>`,
  ];

  if (characters !== '') {
    const map = unicodeMapOf(characters);

    objects.push(`<< /Length ${map.length} >>\nstream\n${map}\nendstream`);
  }

  const body = objects.map((object, index) => `${index + 1} 0 obj\n${object}\nendobj\n`).join('');

  return `%PDF-1.4\n${body}trailer\n<< /Root 1 0 R >>\n%%EOF`;
}

test('예제는 모두 저장 전 검사를 통과한다', () => {
  for (const { pipeline } of PIPELINE_EXAMPLES) {
    const findings = runChecks(parsePipeline(pipeline), { programIds: new Set() });

    const blocked = findings.filter((finding) => finding.level === 'block');

    assert.deepEqual(blocked, [], pipeline.name);
  }
});

test('사진 정리는 줄이고 정보를 지운 사진을 촬영 월 폴더에 옮기고 복사한다', async (context) => {
  const folders = {
    convert: 'work',
    resize: 'work',
    strip: 'work',
    move: 'album',
    backup: 'backup',
  };
  const { root, inbox, run } = setup(context, 'photos', folders);
  const image = sharp({
    create: { width: 3000, height: 1500, channels: 3, background: '#336699' },
  });

  await image
    .withExif({ IFD2: { DateTimeOriginal: '2024:05:06 10:00:00' } })
    .jpeg()
    .toFile(join(inbox, 'photo.jpg'));

  const albumMonth = join(root, 'album', '2024', '05');
  const backupMonth = join(root, 'backup', '2024', '05');

  for (const folder of [albumMonth, backupMonth]) {
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'photo.jpg'), 'old');
  }

  await run('photo.jpg');

  const metadata = await sharp(join(albumMonth, 'photo (1).jpg')).metadata();

  assert.equal(metadata.width, 2560);
  assert.equal(metadata.exif, undefined);

  for (const folder of [albumMonth, backupMonth]) {
    assert.equal(readdirSync(folder).length, 2);
    assert.equal(readFileSync(join(folder, 'photo.jpg'), 'utf8'), 'old');
  }

  assert.deepEqual(readdirSync(inbox), ['photo.jpg']);
});

test('다운로드 정리는 torrent 파일을 버리고 나머지를 나눠 옮긴다', async (context) => {
  const folders = { installer: 'sorted', move: 'sorted' };
  const { root, inbox, trashed, run } = setup(context, 'downloads', folders);

  mkdirSync(join(root, 'sorted', '설치 파일'), { recursive: true });
  mkdirSync(join(root, 'sorted', '문서'), { recursive: true });
  writeFileSync(join(root, 'sorted', '설치 파일', 'setup.dmg'), 'old');
  writeFileSync(join(root, 'sorted', '문서', 'memo.txt'), 'old');
  writeFileSync(join(inbox, 'movie.torrent'), 'data');
  writeFileSync(join(inbox, 'empty.txt'), '');
  writeFileSync(join(inbox, 'setup.dmg'), 'data');
  writeFileSync(join(inbox, 'memo.txt'), 'data');

  for (const name of ['movie.torrent', 'empty.txt', 'setup.dmg', 'memo.txt']) {
    await run(name);
  }

  const installers = join(root, 'sorted', '설치 파일');
  const documents = join(root, 'sorted', '문서');

  assert.deepEqual(trashed, [join(inbox, 'movie.torrent')]);
  assert.deepEqual(readdirSync(installers).sort(), ['setup (1).dmg', 'setup.dmg']);
  assert.deepEqual(readdirSync(documents).sort(), ['empty.txt', 'memo (1).txt', 'memo.txt']);
  assert.equal(readFileSync(join(installers, 'setup.dmg'), 'utf8'), 'old');
  assert.equal(readFileSync(join(documents, 'memo.txt'), 'utf8'), 'old');
});

test('영수증 이름 변경은 결제일이 있는 PDF만 바꾼다', async (context) => {
  const { inbox, run } = setup(context, 'receipts', {});

  writeFileSync(join(inbox, 'scan.txt'), 'data');
  writeFileSync(join(inbox, 'other.pdf'), pdfOf('hello 2026-03-04'));
  await run('scan.txt');
  await run('other.pdf');

  assert.deepEqual(readdirSync(inbox).sort(), ['other.pdf', 'scan.txt']);
});

test('영수증 이름 변경은 결제일을 읽어 이름을 바꾼다', async (context) => {
  const { inbox, run } = setup(context, 'receipts', {});

  writeFileSync(join(inbox, 'scan.pdf'), pdfOf('ABC 2026-03-04', '결제일'));
  await run('scan.pdf');

  assert.deepEqual(readdirSync(inbox), ['영수증 2026-03-04.pdf']);
});

test('중복 파일 정리는 같은 파일 중 하나를 남긴다', async (context) => {
  const { inbox, trashed, run } = setup(context, 'duplicates', {});

  for (const name of ['a.txt', 'b.txt', 'c.txt']) {
    writeFileSync(join(inbox, name), 'same');
  }

  writeFileSync(join(inbox, 'other.txt'), 'else');
  await run('a.txt');

  assert.equal(trashed.length, 2);
  assert.deepEqual(readdirSync(inbox).sort(), ['c.txt', 'other.txt']);
});

test('중복 파일 정리는 빈 파일과 숨김, 임시, 시스템 파일을 건너뛰고 계속한다', async (context) => {
  const { inbox, trashed, run } = setup(context, 'duplicates', {});
  const skipped = [
    '.gitkeep',
    '.hidden',
    '__init__.py',
    'a.CRDOWNLOAD',
    'a.download',
    'a.part',
    'a.tmp',
    'desktop.ini',
    'Thumbs.db',
  ];
  const empty = new Set(['.gitkeep', '__init__.py']);

  for (const name of skipped) {
    writeFileSync(join(inbox, name), empty.has(name) ? '' : 'same');
  }

  writeFileSync(join(inbox, 'x.bin'), 'same');
  writeFileSync(join(inbox, 'y.bin'), 'same');
  await run('x.bin');

  assert.deepEqual(trashed, [join(inbox, 'x.bin'), join(inbox, 'y.bin')]);
  assert.deepEqual(readdirSync(inbox).sort(), [...skipped].sort());
  assert.equal(readFileSync(join(inbox, '.hidden'), 'utf8'), 'same');
});

test('중복 파일 정리 설명은 같은 폴더를 고르라고 알린다', () => {
  const found = PIPELINE_EXAMPLES.find((candidate) => candidate.key === 'duplicates');

  assert.match(found?.description ?? '', /반복 폴더와 비교 폴더를 같은 폴더로/);
});
