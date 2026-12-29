import type { Value } from '../../../shared/expression/index.ts';
import type { NumberedRow } from './types.ts';

export function numberedRows(rows: Value): NumberedRow[] {
  if (!Array.isArray(rows)) {
    throw new Error('행 목록은 맵의 목록이어야 합니다');
  }

  return rows.map((row, index) => {
    const line = index + 1;

    if (!(row instanceof Map)) {
      throw new Error(`${line}번째 행: 행은 맵이어야 합니다`);
    }

    return { line, row };
  });
}

export function columnNames(value: Value, label: string): string[] {
  if (!Array.isArray(value) || !value.every((name) => typeof name === 'string')) {
    throw new Error(`${label}은 열 이름의 목록이어야 합니다`);
  }

  return value;
}

export function cellOf({ line, row }: NumberedRow, column: string): Value {
  const value = row.get(column);

  if (value === undefined) {
    throw new Error(`${line}번째 행: '${column}' 열이 없습니다`);
  }

  return value;
}
