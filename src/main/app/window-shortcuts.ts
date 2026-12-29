export type WindowShortcut =
  'zoomIn' | 'zoomOut' | 'resetZoom' | 'toggleFullScreen' | 'reload' | 'toggleDevTools';

export interface ShortcutInput {
  type: string;
  key: string;
  control: boolean;
  shift: boolean;
  alt: boolean;
  meta: boolean;
  isAutoRepeat: boolean;
}

const ZOOM_IN_KEYS = new Set(['+', '=']);
const ZOOM_OUT_KEYS = new Set(['-', '_']);

function controlShortcut(input: ShortcutInput, isPackaged: boolean): WindowShortcut | undefined {
  const key = input.key.toLowerCase();

  if (input.shift && key === 'i') {
    return isPackaged ? undefined : 'toggleDevTools';
  }

  if (ZOOM_IN_KEYS.has(key)) {
    return 'zoomIn';
  }

  if (ZOOM_OUT_KEYS.has(key)) {
    return 'zoomOut';
  }

  if (input.shift) {
    return undefined;
  }

  if (key === '0') {
    return 'resetZoom';
  }

  if (key === 'r' && !isPackaged) {
    return 'reload';
  }

  return undefined;
}

const REPEATABLE: WindowShortcut[] = ['zoomIn', 'zoomOut'];

function findShortcut(input: ShortcutInput, isPackaged: boolean): WindowShortcut | undefined {
  if (input.key === 'F11' && !input.control && !input.shift) {
    return 'toggleFullScreen';
  }

  if (!input.control) {
    return undefined;
  }

  return controlShortcut(input, isPackaged);
}

export function windowShortcut(
  input: ShortcutInput,
  platform: NodeJS.Platform,
  isPackaged: boolean,
): WindowShortcut | undefined {
  if (platform === 'darwin' || input.type !== 'keyDown' || input.alt || input.meta) {
    return undefined;
  }

  const shortcut = findShortcut(input, isPackaged);

  if (shortcut !== undefined && input.isAutoRepeat && !REPEATABLE.includes(shortcut)) {
    return undefined;
  }

  return shortcut;
}
