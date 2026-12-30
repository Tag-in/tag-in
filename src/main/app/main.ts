import { app, BrowserWindow } from 'electron';
import { prepareApp } from './prepare.ts';
import { registerAppScheme } from './protocol.ts';
import { createTray } from './tray.ts';
import { createWindow, type WindowMemory } from './window.ts';

const DEBUGGING_SWITCHES = [
  'remote-debugging-port',
  'remote-debugging-pipe',
  'renderer-cmd-prefix',
  'gpu-launcher',
  'utility-cmd-prefix',
];

function isTamperedLaunch(): boolean {
  const hasSwitch = DEBUGGING_SWITCHES.some((name) => app.commandLine.hasSwitch(name));

  return app.isPackaged && hasSwitch;
}

async function openWindow(memory: WindowMemory): Promise<void> {
  const [window] = BrowserWindow.getAllWindows();

  if (window === undefined) {
    await createWindow({ memory });

    return;
  }

  if (window.isMinimized()) {
    window.restore();
  }

  window.show();
  window.focus();
}

async function start(): Promise<void> {
  await app.whenReady();

  const { monitoring, library } = await prepareApp();

  function showWindow(): void {
    openWindow(library).catch((error: unknown) => console.error(error));
  }

  createTray(monitoring, showWindow);
  app.on('second-instance', showWindow);
  app.on('activate', showWindow);

  await openWindow(library);
}

function launch(): void {
  app.on('window-all-closed', () => {});
  registerAppScheme();

  start().catch((error: unknown) => {
    console.error(error);
    app.exit(1);
  });
}

if (isTamperedLaunch()) {
  app.exit(1);
} else if (app.requestSingleInstanceLock()) {
  launch();
} else {
  app.quit();
}
