import { join } from 'node:path';
import { app, BrowserWindow, nativeTheme, screen } from 'electron';
import type { Library } from '../engine/library/index.ts';
import { APP_URL } from './app-url.ts';
import { confirmDiscard } from './dialogs.ts';
import { visibleBounds, type SavedBounds } from './window-position.ts';
import { windowShortcut, type WindowShortcut } from './window-shortcuts.ts';

const PRELOAD = join(import.meta.dirname, '../../../dist/preload/preload.cjs');

const DEFAULT_SIZE = { width: 1200, height: 800 };

export type WindowMemory = Pick<Library, 'windowSize' | 'saveWindowSize'>;

export interface WindowOptions {
  show?: boolean;
  preload?: string;
  url?: string;
  memory?: WindowMemory;
}

const ZOOM_STEP = 0.5;

function initialBounds(memory?: WindowMemory): SavedBounds {
  const saved = memory?.windowSize();

  if (saved === undefined) {
    return DEFAULT_SIZE;
  }

  const workAreas = screen.getAllDisplays().map((display) => display.workArea);

  return visibleBounds(saved, workAreas);
}

function runShortcut(window: BrowserWindow, shortcut: WindowShortcut): void {
  const contents = window.webContents;

  if (shortcut === 'zoomIn') {
    contents.setZoomLevel(contents.getZoomLevel() + ZOOM_STEP);
  } else if (shortcut === 'zoomOut') {
    contents.setZoomLevel(contents.getZoomLevel() - ZOOM_STEP);
  } else if (shortcut === 'resetZoom') {
    contents.setZoomLevel(0);
  } else if (shortcut === 'toggleFullScreen') {
    window.setFullScreen(!window.isFullScreen());
  } else if (shortcut === 'reload') {
    contents.reload();
  } else {
    contents.toggleDevTools();
  }
}

export async function createWindow(options: WindowOptions = {}): Promise<BrowserWindow> {
  const { show = true, preload = PRELOAD, url = APP_URL, memory } = options;
  const bounds = initialBounds(memory);

  const window = new BrowserWindow({
    ...bounds,
    minWidth: 800,
    minHeight: 560,
    show,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a0a0a' : '#ffffff',
    webPreferences: {
      preload,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  window.webContents.on('will-prevent-unload', (event) => {
    if (confirmDiscard(window)) {
      event.preventDefault();
    }
  });

  window.webContents.on('before-input-event', (event, input) => {
    const shortcut = windowShortcut(input, process.platform, app.isPackaged);

    if (shortcut === undefined) {
      return;
    }

    event.preventDefault();
    runShortcut(window, shortcut);
  });

  function rememberBounds(): void {
    const normalBounds = window.getNormalBounds();

    memory?.saveWindowSize(normalBounds).catch((error: unknown) => console.error(error));
  }

  window.on('resized', rememberBounds);
  window.on('moved', rememberBounds);

  await window.loadURL(url);

  return window;
}
