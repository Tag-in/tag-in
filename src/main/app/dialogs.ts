import { BrowserWindow, dialog, type OpenDialogOptions, type SaveDialogOptions } from 'electron';
import { parseArguments } from '../../shared/command/index.ts';
import { localDay } from '../../shared/condition/index.ts';
import type { ProgramSummary, RunTarget } from '../../shared/ipc/index.ts';
import type { Pipeline } from '../../shared/pipeline/index.ts';
import { describeChange, plainText } from '../engine/agent/index.ts';
import type { JsonNeeds, PendingCommand } from '../engine/library/index.ts';
import { isInterpreter } from '../engine/program/index.ts';

export async function chooseFolder(title: string): Promise<string | undefined> {
  const options: OpenDialogOptions = { title, properties: ['openDirectory', 'createDirectory'] };
  const parent = BrowserWindow.getFocusedWindow();
  const opened = parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options);
  const { canceled, filePaths } = await opened;

  return canceled ? undefined : filePaths[0];
}

export async function chooseSample(folder?: string): Promise<string | undefined> {
  const options: OpenDialogOptions = {
    title: '미리 볼 파일 선택',
    defaultPath: folder,
    properties: ['openFile'],
  };
  const parent = BrowserWindow.getFocusedWindow();
  const opened = parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options);
  const { canceled, filePaths } = await opened;

  return canceled ? undefined : filePaths[0];
}

const JSON_FILTERS = [{ name: 'JSON', extensions: ['json'] }];

export async function chooseExportFile(name: string): Promise<string | undefined> {
  const options: SaveDialogOptions = {
    title: '파이프라인 내보내기',
    defaultPath: `${name}.json`,
    filters: JSON_FILTERS,
  };
  const parent = BrowserWindow.getFocusedWindow();
  const saved = parent ? dialog.showSaveDialog(parent, options) : dialog.showSaveDialog(options);
  const { canceled, filePath } = await saved;

  return canceled ? undefined : filePath;
}

export async function chooseRunExportFile(): Promise<string | undefined> {
  const today = localDay(new Date());
  const options: SaveDialogOptions = {
    title: '실행 기록 내보내기',
    defaultPath: `실행 기록 ${today}.csv`,
    filters: [{ name: 'CSV', extensions: ['csv'] }],
  };
  const parent = BrowserWindow.getFocusedWindow();
  const saved = parent ? dialog.showSaveDialog(parent, options) : dialog.showSaveDialog(options);
  const { canceled, filePath } = await saved;

  return canceled ? undefined : filePath;
}

export async function chooseImportFile(): Promise<string | undefined> {
  const options: OpenDialogOptions = {
    title: '가져올 파이프라인 선택',
    properties: ['openFile'],
    filters: JSON_FILTERS,
  };
  const parent = BrowserWindow.getFocusedWindow();
  const opened = parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options);
  const { canceled, filePaths } = await opened;

  return canceled ? undefined : filePaths[0];
}

export async function chooseProgram(): Promise<string | undefined> {
  const isWindows = process.platform === 'win32';
  const options: OpenDialogOptions = {
    title: '등록할 실행 파일 선택',
    properties: ['openFile', 'treatPackageAsDirectory', 'noResolveAliases'],
    filters: isWindows ? [{ name: '실행 파일', extensions: ['exe'] }] : [],
  };
  const parent = BrowserWindow.getFocusedWindow();
  const opened = parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options);
  const { canceled, filePaths } = await opened;

  return canceled ? undefined : filePaths[0];
}

export async function chooseRunTargets(kind: RunTarget): Promise<string[]> {
  const isFile = kind === 'file';
  const title = isFile ? '실행할 파일 선택' : '실행할 폴더 선택';
  const selection = isFile ? 'openFile' : 'openDirectory';
  const options: OpenDialogOptions = { title, properties: [selection, 'multiSelections'] };
  const parent = BrowserWindow.getFocusedWindow();
  const opened = parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options);
  const { canceled, filePaths } = await opened;

  return canceled ? [] : filePaths;
}

export async function confirmAddFolders(folders: readonly string[]): Promise<boolean> {
  const list = folders.join('\n');
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    title: 'Tag-in',
    message: '허용 폴더 밖의 파일입니다. 폴더를 허용 목록에 추가할까요?',
    detail: `추가하면 이 폴더 안의 파일을 파이프라인이 바꿀 수 있습니다.\n\n${list}`,
    buttons: ['추가하지 않기', '추가하고 실행'],
    defaultId: 0,
    cancelId: 0,
  });

  return response === 1;
}

export async function confirmAllowFolders(folders: readonly string[]): Promise<boolean> {
  const list = folders.join('\n');
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    title: 'Tag-in',
    message: '이 폴더를 허용 목록에 추가할까요?',
    detail: `허용하면 이 폴더 안의 파일을 파이프라인이 바꿀 수 있습니다.\n\n${list}`,
    buttons: ['취소', '허용'],
    defaultId: 0,
    cancelId: 0,
  });

  return response === 1;
}

export async function confirmWatchFolder(folder: string): Promise<boolean> {
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    title: 'Tag-in',
    message: '감시 폴더를 허용 목록에 추가할까요?',
    detail: `허용하면 이 폴더 안의 파일을 파이프라인이 바꿀 수 있습니다.\n\n${folder}`,
    buttons: ['취소', '허용하고 만들기'],
    defaultId: 0,
    cancelId: 0,
  });

  return response === 1;
}

export async function confirmFolderRemoval(
  folder: string,
  pipelineNames: readonly string[],
): Promise<boolean> {
  const list = pipelineNames.join('\n');
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    title: 'Tag-in',
    message: `허용을 해제하면 파이프라인 ${pipelineNames.length}개의 감시가 멈춥니다.`,
    detail: `${folder}\n\n${list}\n\n다시 허용하면 이어서 처리합니다.`,
    buttons: ['취소', '허용 해제'],
    defaultId: 0,
    cancelId: 0,
  });

  return response === 1;
}

export function confirmDiscard(window: BrowserWindow): boolean {
  const response = dialog.showMessageBoxSync(window, {
    type: 'warning',
    title: 'Tag-in',
    message: '저장하지 않은 변경이 있습니다.',
    detail: '창을 닫으면 변경 내용이 사라집니다.',
    buttons: ['계속 편집', '버리고 닫기'],
    defaultId: 0,
    cancelId: 0,
  });

  return response === 1;
}

export async function confirmRemoval(name: string): Promise<boolean> {
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    title: 'Tag-in',
    message: `'${name}' 파이프라인을 삭제할까요?`,
    detail: '파이프라인 파일을 휴지통으로 옮깁니다. 처리한 파일은 바뀌지 않습니다.',
    buttons: ['취소', '휴지통으로 이동'],
    defaultId: 0,
    cancelId: 0,
  });

  return response === 1;
}

export async function confirmUndo(count: number): Promise<boolean> {
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    title: 'Tag-in',
    message: `실행 ${count}개를 되돌릴까요?`,
    detail:
      '옮기거나 이름을 바꾼 파일은 원래 자리로 돌립니다. 복사본, ZIP 파일, 압축을 푼 폴더, 변환한 파일도 휴지통으로 보냅니다. 목록에 기록을 덧붙인 파일은 그대로 남습니다. 휴지통에 버린 파일은 직접 복원해야 합니다.',
    buttons: ['취소', `실행 ${count}개 되돌리기`],
    defaultId: 0,
    cancelId: 0,
  });

  return response === 1;
}

export async function confirmInterpreter(path: string): Promise<boolean> {
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    title: 'Tag-in',
    message: '셸이나 인터프리터를 등록할까요?',
    detail: `인자로 받은 내용을 코드로 실행할 수 있습니다. 파일 이름이나 잘못 만든 인자만으로도 컴퓨터의 파일이 지워지거나 바뀔 수 있습니다.\n\n${path}`,
    buttons: ['취소', '위험을 알고 등록'],
    defaultId: 0,
    cancelId: 0,
  });

  return response === 1;
}

export async function confirmProgramRemoval(pipelineNames: readonly string[]): Promise<boolean> {
  const list = pipelineNames.join('\n');
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    title: 'Tag-in',
    message: `파이프라인 ${pipelineNames.length}개의 명령 노드가 이 프로그램을 씁니다.`,
    detail: `${list}\n\n해제하면 다시 등록한 뒤 노드에서 프로그램을 새로 골라야 합니다.`,
    buttons: ['취소', '등록 해제'],
    defaultId: 0,
    cancelId: 0,
  });

  return response === 1;
}

async function describeCommand({ program, options }: PendingCommand): Promise<string> {
  const { folder, name, extension } = options;
  const lines = [`프로그램: ${program.path}`];

  if (await isInterpreter(program.path)) {
    lines.push('경고: 셸·인터프리터입니다. 인자를 코드로 실행할 수 있습니다.');
  }

  lines.push('인자:', ...parseArguments(options.arguments).map((argument) => `  ${argument}`));

  if (folder !== undefined) {
    lines.push(`출력 폴더: ${folder}`);
  }

  if (name !== undefined && extension !== undefined) {
    lines.push(`출력 파일: ${name}.${extension}`);
  }

  return lines.join('\n');
}

export async function confirmCommands(commands: readonly PendingCommand[]): Promise<boolean> {
  const described = await Promise.all(commands.map(describeCommand));
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    title: 'Tag-in',
    message: `명령 ${commands.length}개의 실행을 승인할까요?`,
    detail: `승인한 명령은 파일이 들어올 때마다 확인 없이 실행됩니다. 프로그램은 허용 폴더 밖의 파일도 바꿀 수 있습니다.\n\n${described.join('\n\n')}`,
    buttons: ['승인하지 않기', '승인'],
    defaultId: 0,
    cancelId: 0,
  });

  return response === 1;
}

export async function confirmJsonChange(needs: JsonNeeds): Promise<boolean> {
  const { folders, enabled, programs } = needs;
  const hasInterpreter = programs.some((program) => program.isInterpreter);
  const sections: string[] = [];

  if (folders.length > 0) {
    const lines = folders.map(({ written, actual }) => {
      return written === actual ? actual : `${written} → ${actual}`;
    });

    sections.push(['파이프라인이 파일을 바꿀 수 있게 되는 폴더:', ...lines].join('\n'));
  }

  if (enabled.length > 0) {
    sections.push(['켜지는 파이프라인:', ...enabled].join('\n'));
  }

  if (programs.length > 0) {
    const lines = programs.map(({ path, isInterpreter: isShell }) => {
      return isShell ? `${path} (셸·인터프리터)` : path;
    });

    sections.push(['새로 등록하는 프로그램:', ...lines].join('\n'));
  }

  if (hasInterpreter) {
    sections.push(
      '경고: 셸·인터프리터는 인자로 받은 내용을 코드로 실행할 수 있습니다. 컴퓨터의 파일이 지워지거나 바뀔 수 있습니다.',
    );
  }

  const { response } = await dialog.showMessageBox({
    type: 'warning',
    title: 'Tag-in',
    message: 'JSON 변경을 저장할까요?',
    detail: sections.join('\n\n'),
    buttons: ['취소', hasInterpreter ? '위험을 알고 저장' : '허용하고 저장'],
    defaultId: 0,
    cancelId: 0,
  });

  return response === 1;
}

export async function confirmAiFileContent(): Promise<boolean> {
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    title: 'Tag-in',
    message: 'AI에 파일 내용 전달을 허용할까요?',
    detail:
      '파일 이름과 시험 결과를 통해 파일 내용이 AI 회사로 전달될 수 있다는 점을 확인해 주세요. AI가 파일 내용을 읽는 파이프라인을 시험·생성·수정할 수 있고, 결과 경로와 오류 문구를 가리지 않고 보냅니다.',
    buttons: ['취소', '파일 내용 전달 허용'],
    defaultId: 0,
    cancelId: 0,
  });

  return response === 1;
}

const AGENT_CHANGE_TEXT = {
  enable: {
    message: (name: string) => `AI가 '${name}' 파이프라인을 켜려고 합니다.`,
    closing: '켜면 감시 폴더에 들어오는 파일을 확인 없이 처리합니다.',
    button: '켜기',
  },
  update: {
    message: (name: string) => `AI가 켜져 있는 '${name}' 파이프라인을 고치려고 합니다.`,
    closing: '저장하면 바로 새 내용으로 파일을 처리합니다.',
    button: '고친 내용 저장',
  },
  run: {
    message: (name: string) => `AI가 '${name}' 파이프라인을 실행하려고 합니다.`,
    closing: '계속하면 다음 창에서 고른 파일을 이 내용대로 처리합니다.',
    button: '대상 고르기',
  },
};

export async function confirmAgentChange(
  kind: 'enable' | 'update' | 'run',
  pipeline: Pipeline,
  programs: readonly ProgramSummary[],
): Promise<boolean> {
  const text = AGENT_CHANGE_TEXT[kind];
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    title: 'Tag-in',
    message: text.message(plainText(pipeline.name)),
    detail: describeChange(pipeline, programs, text.closing),
    buttons: ['취소', text.button],
    defaultId: 0,
    cancelId: 0,
  });

  return response === 1;
}
