import { jsonText, parseNumber, type Value } from '../../../shared/expression/index.ts';
import type { TableTotal } from '../../../shared/pipeline/index.ts';
import type { PipelineNode } from '../pipeline/index.ts';
import { evaluateForFile } from '../template/index.ts';
import { cellOf, columnNames, numberedRows } from './rows.ts';
import type { NumberedRow, Row } from './types.ts';

function numbersOf(rows: NumberedRow[], column: string): number[] {
  return rows.flatMap((numbered) => {
    const value = cellOf(numbered, column);

    if (value === '' || value === null) {
      return [];
    }

    const number = parseNumber(value);

    if (number === undefined) {
      throw new Error(`${numbered.line}번째 행: '${column}' 열의 값이 숫자가 아닙니다`);
    }

    return [number];
  });
}

function totalOf(rows: NumberedRow[], { column, method }: TableTotal): Value {
  if (method === 'count') {
    return rows.length;
  }

  const numbers = numbersOf(rows, String(column));
  const sum = numbers.reduce((total, number) => total + number, 0);

  if (method === 'sum') {
    return sum;
  }

  if (numbers.length === 0) {
    return '';
  }

  if (method === 'avg') {
    return sum / numbers.length;
  }

  return numbers.reduce((chosen, number) => {
    return method === 'min' ? Math.min(chosen, number) : Math.max(chosen, number);
  });
}

function grouped(rows: NumberedRow[], columns: string[]): NumberedRow[][] {
  const groups = new Map<string, NumberedRow[]>();

  for (const numbered of rows) {
    const cells = columns.map((column) => cellOf(numbered, column));
    const key = jsonText(cells);
    const group = groups.get(key);

    if (group === undefined) {
      groups.set(key, [numbered]);
    } else {
      group.push(numbered);
    }
  }

  return [...groups.values()];
}

export async function summarizeTable(
  node: PipelineNode,
  path: string,
  statPath: string,
): Promise<Row[]> {
  const { options } = node;
  const source = await evaluateForFile(String(options.rows), path, '행 목록', statPath);
  const label = '묶을 열 목록';
  const names =
    options.groupBy === undefined
      ? []
      : await evaluateForFile(String(options.groupBy), path, label, statPath);
  const groupColumns = columnNames(names, label);
  const totals = options.totals as TableTotal[];
  const headers = [...groupColumns, ...totals.map((total) => total.header.trim())];

  if (new Set(headers).size !== headers.length) {
    throw new Error('결과의 열 이름이 겹칩니다');
  }

  const groups = grouped(numberedRows(source), groupColumns);

  return groups.map((rows) => {
    const keys = groupColumns.map((column): [string, Value] => {
      return [column, cellOf(rows[0], column)];
    });
    const results = totals.map((total): [string, Value] => {
      return [total.header.trim(), totalOf(rows, total)];
    });

    return new Map([...keys, ...results]);
  });
}
