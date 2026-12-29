import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { openLibrary } from '../src/main/engine/library/index.ts';
import { approvalHash, inspectProgram, isInterpreter } from '../src/main/engine/program/index.ts';

async function prepare(context: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'program-'));
  const file = async (name: string, mode = 0o755) => {
    const path = join(root, name);

    await writeFile(path, name);
    await chmod(path, mode);

    return path;
  };

  context.after(() => rm(root, { recursive: true, force: true }));

  return { root, file };
}

test('실행 파일의 이름과 SHA-256을 읽는다', async (context) => {
  const { file } = await prepare(context);
  const path = await file('ffmpeg.exe');
  const inspected = await inspectProgram(path);
  const sha256 = createHash('sha256').update('ffmpeg.exe').digest('hex');

  assert.deepEqual(inspected, { name: 'ffmpeg', path, sha256 });
});

test('Windows에서는 .exe만 받는다', async (context) => {
  const { file } = await prepare(context);

  for (const name of ['run.bat', 'run.cmd', 'run.ps1', 'run']) {
    const path = await file(name);

    await assert.rejects(inspectProgram(path, 'win32'), /\.exe/);
  }

  await inspectProgram(await file('TOOL.EXE'), 'win32');
});

test('폴더와 macOS의 .app은 거부한다', async (context) => {
  const { root } = await prepare(context);
  const bundle = join(root, 'Sample.app');

  await mkdir(bundle);

  await assert.rejects(inspectProgram(bundle, 'darwin'), /Contents\/MacOS/);
  await assert.rejects(inspectProgram(root, 'darwin'), /실행 파일이 아닙니다/);
});

test(
  '실행 권한이 없는 파일은 거부한다',
  { skip: process.platform === 'win32' },
  async (context) => {
    const { file } = await prepare(context);
    const path = await file('tool', 0o644);

    await assert.rejects(inspectProgram(path, 'darwin'), /실행 권한/);
  },
);

test('셸과 인터프리터를 알아본다', async () => {
  for (const name of ['bash', 'zsh', 'powershell.exe', 'cmd.exe', 'python3.12', 'node']) {
    assert.equal(await isInterpreter(join('bin', name)), true, name);
  }

  for (const name of ['ffmpeg', 'yt-dlp.exe', 'shasum', 'nodemon']) {
    assert.equal(await isInterpreter(join('bin', name)), false, name);
  }
});

test('등록 목록은 다시 열어도 남고, 같은 파일을 다시 고르면 ID를 유지한다', async (context) => {
  const { root, file } = await prepare(context);
  const dataDir = join(root, 'data');
  const open = () => openLibrary({ dataDir, trash: async () => undefined });
  const path = await file('tool.exe');
  const library = await open();

  await library.addProgram(await inspectProgram(path));

  const [added] = (await library.snapshot()).programs;

  await writeFile(path, 'updated');
  await library.addProgram(await inspectProgram(path));

  const reopened = await open();
  const stored = JSON.parse(await readFile(join(dataDir, 'programs.json'), 'utf8'));

  const sha256 = createHash('sha256').update('updated').digest('hex');

  assert.deepEqual((await reopened.snapshot()).programs, [{ ...added, sha256 }]);
  assert.equal(stored.programs[0].sha256, sha256);

  await reopened.removeProgram(added.id);

  assert.deepEqual((await (await open()).snapshot()).programs, []);
});

test('읽지 못하는 목록은 덮어쓰지 않는다', async (context) => {
  const { root, file } = await prepare(context);
  const dataDir = join(root, 'data');
  const programsPath = join(dataDir, 'programs.json');

  await mkdir(dataDir);
  await writeFile(programsPath, '{');

  const library = await openLibrary({ dataDir, trash: async () => undefined });
  const inspected = await inspectProgram(await file('tool.exe'));

  await assert.rejects(library.addProgram(inspected), /프로그램 목록/);
  assert.equal(await readFile(programsPath, 'utf8'), '{');
  assert.match((await library.snapshot()).programsError ?? '', /programs\.json/);
});

test('바꾼 이름은 다시 등록해도 남고 명령 승인은 유지된다', async (context) => {
  const { root, file } = await prepare(context);
  const dataDir = join(root, 'data');
  const open = () => openLibrary({ dataDir, trash: async () => undefined });
  const path = await file('tool.exe');
  const library = await open();

  await library.addProgram(await inspectProgram(path));

  const [added] = (await library.snapshot()).programs;
  const options = { program: added.id, arguments: '${input}' };

  await library.approve([approvalHash(added.sha256, options)]);
  await library.renameProgram(added.id, '변환기');
  await library.addProgram(await inspectProgram(path));

  const reopened = await open();
  const [renamed] = (await reopened.snapshot()).programs;

  assert.deepEqual(renamed, { ...added, name: '변환기' });
  await reopened.authorize(options);
});
