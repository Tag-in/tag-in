import type { MenuItemConstructorOptions } from 'electron';

const SEPARATOR: MenuItemConstructorOptions = { type: 'separator' };

const APP_MENU: MenuItemConstructorOptions = {
  label: 'Tag-in',
  submenu: [
    { role: 'about', label: 'Tag-in 정보' },
    SEPARATOR,
    { role: 'services', label: '서비스' },
    SEPARATOR,
    { role: 'hide', label: 'Tag-in 가리기' },
    { role: 'hideOthers', label: '기타 가리기' },
    { role: 'unhide', label: '모두 보기' },
    SEPARATOR,
    { role: 'quit', label: 'Tag-in 종료' },
  ],
};

const EDIT_MENU: MenuItemConstructorOptions = {
  label: '편집',
  submenu: [
    { role: 'undo', label: '실행 취소' },
    { role: 'redo', label: '다시 실행' },
    SEPARATOR,
    { role: 'cut', label: '오려두기' },
    { role: 'copy', label: '복사' },
    { role: 'paste', label: '붙여넣기' },
    { role: 'delete', label: '삭제' },
    { role: 'selectAll', label: '전체 선택' },
  ],
};

function viewMenu(isPackaged: boolean): MenuItemConstructorOptions {
  const items: MenuItemConstructorOptions[] = [
    { role: 'resetZoom', label: '실제 크기' },
    { role: 'zoomIn', label: '확대' },
    { role: 'zoomOut', label: '축소' },
    SEPARATOR,
    { role: 'togglefullscreen', label: '전체 화면' },
  ];

  if (!isPackaged) {
    items.push(
      SEPARATOR,
      { role: 'reload', label: '새로 고침' },
      { role: 'toggleDevTools', label: '개발자 도구' },
    );
  }

  return { label: '보기', submenu: items };
}

export function menuTemplate(
  platform: NodeJS.Platform,
  isPackaged: boolean,
): MenuItemConstructorOptions[] | undefined {
  if (platform !== 'darwin') {
    return undefined;
  }

  return [
    APP_MENU,
    { label: '파일', submenu: [{ role: 'close', label: '창 닫기' }] },
    EDIT_MENU,
    viewMenu(isPackaged),
    { label: '창', role: 'window', submenu: [{ role: 'minimize', label: '최소화' }] },
  ];
}
