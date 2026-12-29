import { jsonText, toText, parseNumber, type Value } from '../../../shared/expression/index.ts';
import type { RecordColumn } from '../../../shared/pipeline/index.ts';
import type { PipelineNode } from '../pipeline/index.ts';
import {
  evaluateForFile,
  evaluateValue,
  fileValues,
  render,
  TemplateError,
  type TemplateValues,
} from '../template/index.ts';
import { cellOf, columnNames, numberedRows } from './rows.ts';
import type { NumberedRow, Row } from './types.ts';

function forRow<Result>(line: number, work: () => Result): Result {
  try {
    return work();
  } catch (error) {
    if (!(error instanceof TemplateError) || error.kind === 'limit') {
      throw error;
    }

    if (error.kind === 'range') {
      throw new Error(`${line}번째 행: ${error.input}이 없는 열이나 범위 밖의 값을 가리킵니다`);
    }

    throw new Error(`${line}번째 행: ${error.message}`);
  }
}

function filtered(rows: NumberedRow[], source: string, values: TemplateValues): NumberedRow[] {
  const now = new Date();

  return rows.filter(({ line, row }) => {
    const result = forRow(line, () => {
      return evaluateValue(source, values, '거를 조건', now, { row });
    });

    if (typeof result !== 'boolean') {
      throw new Error(`${line}번째 행: 거를 조건의 결과가 참이나 거짓이 아닙니다`);
    }

    return result;
  });
}

function mapped(
  rows: NumberedRow[],
  columns: RecordColumn[],
  values: TemplateValues,
): NumberedRow[] {
  const now = new Date();

  return rows.map(({ line, row }) => {
    const entries = columns.map(({ header, value }): [string, string] => {
      const name = header.trim();
      const text = forRow(line, () => render(value, values, `'${name}' 열`, now, { row }));

      return [name, text];
    });

    return { line, row: new Map<string, Value>(entries) };
  });
}

function distinct(rows: NumberedRow[], columns: string[]): NumberedRow[] {
  if (columns.length === 0) {
    return rows;
  }

  const seen = new Set<string>();

  return rows.filter((numbered) => {
    const cells = columns.map((column) => cellOf(numbered, column));
    const key = jsonText(cells);

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);

    return true;
  });
}

function sortKey(numbered: NumberedRow, column: string, isNumeric: boolean) {
  const value = cellOf(numbered, column);

  if (value === '' || value === null) {
    return undefined;
  }

  const { line } = numbered;

  if (!isNumeric) {
    if (Array.isArray(value) || value instanceof Map) {
      throw new Error(`${line}번째 행: '${column}' 열의 값은 정렬할 수 없습니다`);
    }

    return toText(value);
  }

  const number = parseNumber(value);

  if (number === undefined) {
    throw new Error(`${line}번째 행: '${column}' 열의 값이 숫자가 아닙니다`);
  }

  return number;
}

function sorted(
  rows: NumberedRow[],
  column: string,
  isNumeric: boolean,
  isDescending: boolean,
): NumberedRow[] {
  const direction = isDescending ? -1 : 1;
  const keyed = rows.map((numbered) => {
    return { numbered, key: sortKey(numbered, column, isNumeric) };
  });

  keyed.sort((first, second) => {
    if (first.key === second.key) {
      return 0;
    }

    if (first.key === undefined) {
      return 1;
    }

    if (second.key === undefined) {
      return -1;
    }

    return first.key < second.key ? -direction : direction;
  });

  return keyed.map(({ numbered }) => numbered);
}

export async function transformTable(
  node: PipelineNode,
  path: string,
  statPath: string,
): Promise<Row[]> {
  const { options } = node;
  const source = await evaluateForFile(String(options.rows), path, '행 목록', statPath);
  const values = { ...(await fileValues(path, statPath)), counter: '' };
  let rows = numberedRows(source);

  if (options.filter !== undefined) {
    rows = filtered(rows, String(options.filter), values);
  }

  const columns = (options.columns ?? []) as RecordColumn[];

  if (columns.length > 0) {
    rows = mapped(rows, columns, values);
  }

  if (options.distinct !== undefined) {
    const label = '중복 기준 열 목록';
    const names = await evaluateForFile(String(options.distinct), path, label, statPath);

    rows = distinct(rows, columnNames(names, label));
  }

  if (options.sortBy !== undefined) {
    const column = render(String(options.sortBy), values, '정렬할 열');
    const isNumeric = options.compare === 'number';

    rows = sorted(rows, column, isNumeric, options.order === 'desc');
  }

  return rows.map(({ row }) => row);
}
