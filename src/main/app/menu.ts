import { app, Menu } from 'electron';
import { menuTemplate } from './menu-template.ts';

export function setAppMenu(): void {
  const template = menuTemplate(process.platform, app.isPackaged);

  if (template === undefined) {
    Menu.setApplicationMenu(null);

    return;
  }

  const menu = Menu.buildFromTemplate(template);

  Menu.setApplicationMenu(menu);
}
