import { app, ipcMain, type WebContents } from 'electron';
import { z } from 'zod';
import { APP_INFO_CHANNEL } from '../../shared/ipc/index.ts';
import { readAppInfo } from './info.ts';
import { handle } from './ipc.ts';
import { registerLibrary, type Registered } from './library-ipc.ts';
import { setAppMenu } from './menu.ts';
import { serveRenderer } from './protocol.ts';

const ALLOWED_PERMISSIONS = new Set(['clipboard-sanitized-write']);

function restrictPermissions(contents: WebContents): void {
  contents.session.setPermissionRequestHandler((_, permission, decide) => {
    decide(ALLOWED_PERMISSIONS.has(permission));
  });
  contents.session.setPermissionCheckHandler((_, permission) => {
    return ALLOWED_PERMISSIONS.has(permission);
  });
}

function blockNavigation(): void {
  app.on('web-contents-created', (_, contents) => {
    restrictPermissions(contents);
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-frame-navigate', (event) => event.preventDefault());
    contents.on('will-redirect', (event) => event.preventDefault());
  });
}

export async function prepareApp(): Promise<Registered> {
  blockNavigation();
  setAppMenu();
  serveRenderer();
  handle(ipcMain, APP_INFO_CHANNEL, z.tuple([]), readAppInfo);

  return registerLibrary();
}
