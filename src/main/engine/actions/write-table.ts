import { toText, type Value } from '../../../shared/expression/index.ts';
import { NEWLINE, type OnPlace } from '../safe-fs/index.ts';
import { evaluateForFile } from '../template/index.ts';
import { cell } from './record.ts';
import type { ActionResult, WriteTableOptions } from './types.ts';
import { createTextFile, planWriteFile } from './write-file.ts';

function cellText(value: Value | undefined, line: number): string {
  if (value === undefined || value === null) {
    return '';
  }

  if (Array.isArray(value) || value instanceof Map) {
    throw new Error(`${line}번째 행: 칸에는 목록이나 맵을 쓸 수 없습니다`);
  }

  return toText(value);
}

function assertRows(rows: Value): asserts rows is Map<string, Value>[] {
  if (!Array.isArray(rows) || !rows.every((row) => row instanceof Map)) {
    throw new Error('행 목록은 맵의 목록이어야 합니다');
  }
}

function assertColumns(columns: Value): asserts columns is string[] {
  const isNames =
    Array.isArray(columns) &&
    columns.length > 0 &&
    columns.every((column) => typeof column === 'string');

  if (!isNames || new Set(columns).size !== columns.length) {
    throw new Error('열 순서 목록은 겹치지 않는 글자의 목록이어야 합니다');
  }
}

function firstColumns(rows: Map<string, Value>[]): string[] {
  const columns = [...(rows[0]?.keys() ?? [])];

  if (columns.length === 0) {
    throw new Error('쓸 열이 없습니다. 열 순서 목록을 정해 주세요');
  }

  const known = new Set(columns);

  for (const [index, row] of rows.entries()) {
    const hasUnknown = [...row.keys()].some((column) => !known.has(column));

    if (hasUnknown) {
      throw new Error(`${index + 1}번째 행: 첫 행에 없는 열이 있습니다`);
    }
  }

  return columns;
}

function tableText(rows: Value, columns: Value | undefined): string {
  assertRows(rows);

  if (columns !== undefined) {
    assertColumns(columns);
  }

  const headers = columns ?? firstColumns(rows);
  const lines = rows.map((row, index) => {
    const cells = headers.map((header) => cellText(row.get(header), index + 1));

    return cells.map(cell).join(',');
  });
  const headerLine = headers.map(cell).join(',');

  return [headerLine, ...lines].map((line) => `${line}${NEWLINE}`).join('');
}

export async function planWriteTable(
  source: string,
  options: WriteTableOptions,
  statPath = source,
): Promise<{ target: string; content: string }> {
  const { folder, name } = options;
  const { target } = await planWriteFile(source, { folder, name, content: '' }, statPath);
  const rows = await evaluateForFile(options.rows, source, '행 목록', statPath);
  const columns =
    options.columns === undefined
      ? undefined
      : await evaluateForFile(options.columns, source, '열 순서 목록', statPath);

  return { target, content: tableText(rows, columns) };
}

export async function executeWriteTable(
  source: string,
  options: WriteTableOptions,
  allowedDirs: readonly string[],
  onPlace?: OnPlace,
): Promise<ActionResult> {
  const plan = await planWriteTable(source, options);
  const path = await createTextFile(source, plan, options, allowedDirs, onPlace);

  return { operation: 'writeTable', from: source, to: path };
}
