import assert from 'node:assert/strict';
import { test } from 'node:test';
import { visibleBounds } from '../src/main/app/window-position.ts';
import { menuTemplate } from '../src/main/app/menu-template.ts';
import { windowShortcut, type ShortcutInput } from '../src/main/app/window-shortcuts.ts';

function input(key: string, overrides: Partial<ShortcutInput> = {}): ShortcutInput {
  return {
    type: 'keyDown',
    key,
    control: false,
    shift: false,
    alt: false,
    meta: false,
    isAutoRepeat: false,
    ...overrides,
  };
}

test('macOS에서만 앱 메뉴를 만든다', () => {
  assert.equal(menuTemplate('win32', false), undefined);
  assert.equal(menuTemplate('linux', false), undefined);
  assert.equal(menuTemplate('darwin', false)?.length, 5);
});

test('macOS 보기 메뉴의 개발 항목은 패키징되지 않았을 때만 있다', () => {
  const countItems = (isPackaged: boolean): number => {
    const view = menuTemplate('darwin', isPackaged)?.find((menu) => menu.label === '보기');
    const items = Array.isArray(view?.submenu) ? view.submenu : [];

    return items.length;
  };

  assert.ok(countItems(false) > countItems(true));
});

test('Windows에서 확대·축소·기본 크기·전체 화면을 처리한다', () => {
  assert.equal(windowShortcut(input('+', { control: true }), 'win32', true), 'zoomIn');
  assert.equal(windowShortcut(input('=', { control: true }), 'win32', true), 'zoomIn');
  assert.equal(windowShortcut(input('-', { control: true }), 'win32', true), 'zoomOut');
  assert.equal(windowShortcut(input('0', { control: true }), 'win32', true), 'resetZoom');
  assert.equal(windowShortcut(input('F11'), 'win32', true), 'toggleFullScreen');
});

test('새로 고침과 개발자 도구는 개발 모드에서만 처리한다', () => {
  const reload = input('r', { control: true });
  const tools = input('I', { control: true, shift: true });

  assert.equal(windowShortcut(reload, 'win32', false), 'reload');
  assert.equal(windowShortcut(tools, 'win32', false), 'toggleDevTools');
  assert.equal(windowShortcut(reload, 'win32', true), undefined);
  assert.equal(windowShortcut(tools, 'win32', true), undefined);
});

test('macOS와 키를 뗄 때, 보조 키 조합은 처리하지 않는다', () => {
  assert.equal(windowShortcut(input('+', { control: true }), 'darwin', false), undefined);
  assert.equal(
    windowShortcut(input('+', { control: true, type: 'keyUp' }), 'win32', false),
    undefined,
  );
  assert.equal(windowShortcut(input('+', { control: true, alt: true }), 'win32', false), undefined);
  assert.equal(windowShortcut(input('r'), 'win32', false), undefined);
  assert.equal(
    windowShortcut(input('0', { control: true, shift: true }), 'win32', false),
    undefined,
  );
});

test('키를 누르고 있을 때 확대·축소만 반복한다', () => {
  const held = { isAutoRepeat: true };

  assert.equal(windowShortcut(input('+', { control: true, ...held }), 'win32', true), 'zoomIn');
  assert.equal(windowShortcut(input('F11', held), 'win32', true), undefined);
  assert.equal(windowShortcut(input('r', { control: true, ...held }), 'win32', false), undefined);
});

test('제목 줄을 잡을 수 없는 창 위치는 버리고 크기만 쓴다', () => {
  const areas = [{ x: 0, y: 25, width: 1440, height: 875 }];
  const size = { width: 1000, height: 700 };

  assert.deepEqual(visibleBounds(size, areas), size);
  assert.deepEqual(visibleBounds({ ...size, x: 100, y: 100 }, areas), { ...size, x: 100, y: 100 });
  assert.deepEqual(visibleBounds({ ...size, x: 2000, y: 100 }, areas), size);
  assert.deepEqual(visibleBounds({ ...size, x: -950, y: 100 }, areas), size);
  assert.deepEqual(visibleBounds({ ...size, x: 100, y: -300 }, areas), size);
  assert.deepEqual(visibleBounds({ ...size, x: 100, y: 890 }, areas), size);
});
