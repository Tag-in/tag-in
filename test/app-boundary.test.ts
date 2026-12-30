import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { isAppUrl } from '../src/main/app/app-url.ts';
import { limitPermissions } from '../src/main/app/permissions.ts';
import { rendererFile } from '../src/main/app/renderer-file.ts';
import { systemTool } from '../src/main/engine/process/index.ts';

const ROOT = resolve('dist/renderer');
const PROJECT = join(import.meta.dirname, '..');

const FOREIGN_URLS = [
  'app://other/index.html',
  'app://tag-in.evil.com/index.html',
  'app://tag-in:80/index.html',
  'app://user@other/index.html',
  'https://tag-in/index.html',
  'file:///C:/Windows/win.ini',
  'javascript:alert(1)',
  'app:tag-in',
  '',
  'app://',
];

test('앱 주소가 아니면 거부한다', () => {
  for (const url of FOREIGN_URLS) {
    assert.equal(isAppUrl(url), false, url);
    assert.equal(rendererFile(ROOT, url), undefined, url);
  }
});

const HOSTILE_PATHS = [
  '../../package.json',
  '..%2f..%2fpackage.json',
  '..%5c..%5cpackage.json',
  '%2e%2e/%2e%2e/package.json',
  '%252e%252e%252fpackage.json',
  'C:/Windows/win.ini',
  '%5c%5cserver%5cshare%5cfile',
  '//server/share/file',
  '%00',
  '%',
  '%E0%A4%A',
  `${'a/'.repeat(20_000)}x`,
];

test('화면 폴더 밖을 가리키는 주소는 파일을 주지 않는다', () => {
  for (const path of HOSTILE_PATHS) {
    const file = rendererFile(ROOT, `app://tag-in/${path}`);

    assert.ok(file === undefined || file.startsWith(ROOT + sep), path);
  }
});

test('깨진 주소는 오류를 던지지 않고, 올바른 주소는 파일을 준다', () => {
  assert.equal(rendererFile(ROOT, 'app://tag-in/%'), undefined);
  assert.equal(rendererFile(ROOT, 'app://tag-in/%00'), undefined);
  assert.equal(rendererFile(ROOT, 'app://tag-in/index.html?x=1#y'), join(ROOT, 'index.html'));
});

function sources(folder: string): string[] {
  const entries = readdirSync(folder, { recursive: true, withFileTypes: true });
  const files = entries.filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name));

  return files.map((entry) => readFileSync(join(entry.parentPath, entry.name), 'utf8'));
}

test('운영체제에 주소 스킴을 등록하지 않는다', () => {
  const config = readFileSync(join(PROJECT, 'electron-builder.yml'), 'utf8');
  const found = sources(join(PROJECT, 'src')).some((text) => {
    return /setAsDefaultProtocolClient|['"]open-url['"]/.test(text);
  });

  assert.equal(found, false);
  assert.doesNotMatch(config, /^\s*protocols:/m);
});

test('화면에는 복사 권한만 준다', () => {
  type Handlers = Parameters<typeof limitPermissions>[0];
  type Check = (contents: null, permission: string) => boolean;
  type Ask = (contents: null, permission: string, respond: (isGranted: boolean) => void) => void;

  let check: Check | undefined;
  let ask: Ask | undefined;

  limitPermissions({
    setPermissionCheckHandler: (handler: unknown) => {
      check = handler as Check;
    },
    setPermissionRequestHandler: (handler: unknown) => {
      ask = handler as Ask;
    },
  } as Handlers);

  for (const permission of ['media', 'geolocation', 'openExternal', 'clipboard-read', 'hid']) {
    assert.equal(check?.(null, permission), false);
    ask?.(null, permission, (isGranted) => assert.equal(isGranted, false));
  }

  assert.equal(check?.(null, 'clipboard-sanitized-write'), true);
});

test('Windows 도구는 시스템 폴더의 절대 경로로 부른다', () => {
  const expected = 'D:\\Win\\System32\\taskkill.exe';

  assert.equal(systemTool('taskkill.exe', { SystemRoot: 'D:\\Win' }), expected);
  assert.equal(systemTool('taskkill.exe', {}), 'C:\\Windows\\System32\\taskkill.exe');

  for (const text of sources(join(PROJECT, 'src/main'))) {
    assert.doesNotMatch(text, /\b(spawn|execFile)\(\s*['"]/);
  }
});

test('배포판의 보안 설정을 켜 둔다', () => {
  const config = readFileSync(join(PROJECT, 'electron-builder.yml'), 'utf8');

  assert.match(config, /runAsNode: false/);
  assert.match(config, /enableNodeOptionsEnvironmentVariable: false/);
  assert.match(config, /enableNodeCliInspectArguments: false/);
  assert.match(config, /enableEmbeddedAsarIntegrityValidation: true/);
  assert.match(config, /onlyLoadAppFromAsar: true/);
});
