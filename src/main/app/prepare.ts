import { app, ipcMain, session } from 'electron';
import { z } from 'zod';
import { APP_INFO_CHANNEL } from '../../shared/ipc/index.ts';
import { readAppInfo } from './info.ts';
import { handle } from './ipc.ts';
import { registerLibrary, type Registered } from './library-ipc.ts';
import { setAppMenu } from './menu.ts';
import { limitPermissions } from './permissions.ts';
import { serveRenderer } from './protocol.ts';

function blockNavigation(): void {
  app.on('web-contents-created', (_, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-frame-navigate', (event) => event.preventDefault());
    contents.on('will-redirect', (event) => event.preventDefault());
  });
}

export async function prepareApp(): Promise<Registered> {
  blockNavigation();
  limitPermissions(session.defaultSession);
  setAppMenu();
  serveRenderer();
  handle(ipcMain, APP_INFO_CHANNEL, z.tuple([]), readAppInfo);

  return registerLibrary();
}
