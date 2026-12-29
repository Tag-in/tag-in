import { folderTrigger, NODE_TYPES } from '../../../shared/pipeline/index.ts';
import type { Pipeline, PipelineNode } from '../../../shared/pipeline/index.ts';
import type { Program } from '../program/index.ts';

export const ACTION_LINE_LIMIT = 20;

const CONTROL_TYPES = new Set([
  'condition',
  'switch',
  'duplicate',
  'extract',
  'set',
  'transformTable',
  'summarizeTable',
  'call',
  'return',
  'stop',
  'wait',
  'forEach',
  'while',
  'break',
  'continue',
]);

const UNKNOWN_PROGRAM = '알 수 없는 프로그램';

type ProgramPath = Pick<Program, 'id' | 'path'>;

export function plainText(value: string): string {
  return value.replace(/\p{Cc}|[\u{2028}\u{2029}]/gu, ' ');
}

function isActionNode(node: PipelineNode): boolean {
  const definition = NODE_TYPES[node.type];

  if (definition?.trigger === true) {
    return false;
  }

  return !CONTROL_TYPES.has(node.type);
}

function targetOf(node: PipelineNode): string | undefined {
  const folder = node.options.folder;

  if (typeof folder !== 'string' || folder === '') {
    return undefined;
  }

  const subfolder = node.options.subfolder;

  if (typeof subfolder !== 'string' || subfolder === '') {
    return folder;
  }

  return `${folder}/${subfolder}`;
}

function actionLine(node: PipelineNode): string {
  const label = NODE_TYPES[node.type]?.label ?? node.type;
  const target = targetOf(node);

  if (target === undefined) {
    return `- ${label}`;
  }

  return `- ${label} → ${target}`;
}

function warningBlock(pipeline: Pipeline, programs: readonly ProgramPath[]): string | undefined {
  const lines: string[] = [];

  if (pipeline.nodes.some((node) => node.type === 'trash')) {
    lines.push('경고: 조건에 맞는 파일을 휴지통으로 보냅니다.');
  }

  const commands = pipeline.nodes.filter((node) => node.type === 'command');

  if (commands.length > 0) {
    lines.push('경고: 파일이 들어올 때마다 외부 프로그램을 실행합니다.');
  }

  for (const command of commands) {
    const programId = command.options.program;
    const program = programs.find((candidate) => candidate.id === programId);
    const shown = program?.path ?? programId;

    if (typeof shown === 'string' && shown !== '') {
      lines.push(plainText(shown));
    } else {
      lines.push(UNKNOWN_PROGRAM);
    }
  }

  if (lines.length === 0) {
    return undefined;
  }

  return lines.join('\n');
}

function folderBlock(pipeline: Pipeline): string | undefined {
  const trigger = folderTrigger(pipeline);

  if (trigger === undefined) {
    return undefined;
  }

  const heading = trigger.type === 'schedule' ? '예약 실행 폴더:' : '감시 폴더:';
  const folder = String(trigger.options.folder ?? '');
  const depth = trigger.options.depth;
  const lines = [heading, folder];

  if (typeof depth === 'number' && depth >= 1) {
    lines.push(`(하위 폴더 ${depth}단계까지)`);
  }

  return lines.join('\n');
}

function actionBlock(pipeline: Pipeline): string | undefined {
  const lines = pipeline.nodes.filter(isActionNode).map(actionLine);

  if (lines.length === 0) {
    return undefined;
  }

  const shown = lines.slice(0, ACTION_LINE_LIMIT);
  const hidden = lines.length - shown.length;

  if (hidden > 0) {
    shown.push(`그 밖에 ${hidden}개`);
  }

  return ['동작:', ...shown].join('\n');
}

export function describeChange(
  pipeline: Pipeline,
  programs: readonly ProgramPath[],
  closing: string,
): string {
  const blocks = [
    warningBlock(pipeline, programs),
    folderBlock(pipeline),
    actionBlock(pipeline),
    closing,
  ];

  return blocks.filter((block): block is string => block !== undefined).join('\n\n');
}
