import { cronProblem } from '../../cron/index.ts';
import { parseArguments, usesVariable } from '../../command/index.ts';
import { nameRulesProblem } from './name-rules.ts';
import { RECORD_COLUMNS } from './checks.ts';
import type { RecordColumn, TableTotal } from '../types.ts';

export function commandProblem(options: Record<string, unknown>): string | undefined {
  const parsed = parseArguments(options.arguments as string);
  const hasFolder = options.folder !== undefined;

  if (usesVariable(parsed, 'output')) {
    const hasFileName = options.name !== undefined && options.extension !== undefined;

    if (!hasFolder || !hasFileName) {
      return '${output}을 쓰면 출력 폴더, 출력 이름, 확장자가 필요합니다';
    }
  }

  if (usesVariable(parsed, 'outputDir') && !hasFolder) {
    return '${outputDir}를 쓰면 출력 폴더가 필요합니다';
  }

  return undefined;
}

export function imageResizeProblem(options: Record<string, unknown>): string | undefined {
  const hasBox = options.width !== undefined || options.height !== undefined;
  const methods = [options.longSide !== undefined, options.percent !== undefined, hasBox];

  if (methods.filter(Boolean).length > 1) {
    return '긴 변, 퍼센트, 가로·세로 중 한 가지 방식만 정해 주세요';
  }

  if (!methods.some(Boolean) && options.rotate === undefined) {
    return '줄일 크기나 회전 중 하나는 정해 주세요';
  }

  if (options.fit === 'cover' && (options.width === undefined || options.height === undefined)) {
    return '정확한 크기로 자르려면 가로와 세로를 모두 정해 주세요';
  }

  return undefined;
}

export function replaceNameProblem(options: Record<string, unknown>): string | undefined {
  const { find, regex, letterCase, spaces, rules } = options;
  const isEmpty = find === undefined && letterCase === undefined && spaces === undefined;

  if (isEmpty && rules === undefined) {
    return '찾을 말, 대소문자, 공백 정리, 추가 규칙 중 하나는 정해 주세요';
  }

  if (rules !== undefined) {
    const problem = nameRulesProblem(rules);

    if (problem !== undefined) {
      return problem;
    }
  }

  if (regex === true && typeof find === 'string') {
    try {
      new RegExp(find, 'u');
    } catch {
      return '정규식이 잘못됐습니다';
    }
  }

  return undefined;
}

export function recordProblem(options: Record<string, unknown>): string | undefined {
  const columns = options.columns as string[];
  const extraColumns = (options.extraColumns ?? []) as RecordColumn[];

  if (columns.length === 0 && extraColumns.length === 0) {
    return '기록할 열이나 추가 열을 하나는 정해 주세요';
  }

  const fixedHeaders = columns.map((column) => RECORD_COLUMNS[column]);
  const extraHeaders = extraColumns.map((column) => column.header.trim());
  const headers = [...fixedHeaders, ...extraHeaders];

  if (new Set(headers).size !== headers.length) {
    return '열 머리글이 겹칩니다';
  }

  return undefined;
}

function duplicateHeaderProblem(headers: readonly string[]): string | undefined {
  const names = headers.map((header) => header.trim());

  if (new Set(names).size !== names.length) {
    return '열 머리글이 겹칩니다';
  }

  return undefined;
}

export function columnProblem(options: Record<string, unknown>): string | undefined {
  const columns = (options.columns ?? []) as RecordColumn[];

  return duplicateHeaderProblem(columns.map((column) => column.header));
}

export function totalProblem(options: Record<string, unknown>): string | undefined {
  const totals = options.totals as TableTotal[];

  return duplicateHeaderProblem(totals.map((total) => total.header));
}

export function scheduleProblem(options: Record<string, unknown>): string | undefined {
  const { repeat, time, weekday, every, seconds, cron } = options;

  if (repeat === 'seconds') {
    return seconds === undefined ? '간격(초)을 정해 주세요' : undefined;
  }

  if (repeat === 'cron') {
    return typeof cron === 'string' ? cronProblem(cron) : 'cron식을 적어 주세요';
  }

  if (repeat === 'interval') {
    return every === undefined ? '간격(분)을 정해 주세요' : undefined;
  }

  if (time === undefined) {
    return '시각을 정해 주세요';
  }

  if (repeat === 'weekly' && weekday === undefined) {
    return '요일을 정해 주세요';
  }

  return undefined;
}
