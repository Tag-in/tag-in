import { lstat } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { RECORD_COLUMNS } from '../../../shared/pipeline/index.ts';
import { localDay } from '../../../shared/condition/index.ts';
import { appendRow, assertDirectory } from '../safe-fs/index.ts';
import { fileValues, render } from '../template/index.ts';
import { cleanName } from './clean-name.ts';
import type { RecordOptions } from './types.ts';

const FORMULA_START = /^[=+\-@\t\r]/;

const PLAIN_NUMBER = /^-(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/;

const NEEDS_QUOTES = /[",\r\n]/;

export function cell(value: string): string {
  const isFormula = FORMULA_START.test(value) && !PLAIN_NUMBER.test(value);
  const safe = isFormula ? `'${value}` : value;

  return NEEDS_QUOTES.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

function localTime(date: Date): string {
  const time = date.toTimeString().slice(0, 8);

  return `${localDay(date)} ${time}`;
}

export async function planRecord(
  source: string,
  options: RecordOptions,
  statPath = source,
): Promise<string> {
  const values = await fileValues(source, statPath);
  const stem = render(options.name, { ...values, counter: '' }, 'CSV 파일 이름');

  return join(options.folder, cleanName(stem, '.csv'));
}

export async function extraValues(
  source: string,
  options: RecordOptions,
  statPath = source,
): Promise<string[]> {
  const columns = options.extraColumns ?? [];
  const values = await fileValues(source, statPath);

  return columns.map(({ header, value }) => {
    return render(value, { ...values, counter: '' }, `'${header}' 열`);
  });
}

export async function executeRecord(
  source: string,
  options: RecordOptions,
  allowedDirs: readonly string[],
): Promise<string> {
  const target = await planRecord(source, options);
  const values = await fileValues(source);
  const { size, mtime } = await lstat(source);
  const fields: Record<string, string> = {
    name: basename(source).normalize('NFC'),
    ext: extname(source).slice(1),
    kind: values.kind,
    size: String(size),
    modified: localTime(mtime),
    processed: localTime(new Date()),
    path: source.normalize('NFC'),
  };
  const extraColumns = options.extraColumns ?? [];
  const headers = [
    ...options.columns.map((column) => RECORD_COLUMNS[column]),
    ...extraColumns.map((column) => column.header),
  ];
  const cells = [
    ...options.columns.map((column) => fields[column]),
    ...(await extraValues(source, options)),
  ];
  const header = headers.map(cell).join(',');
  const row = cells.map(cell).join(',');

  await assertDirectory(options.folder);
  await appendRow(target, header, row, allowedDirs);

  return target;
}
