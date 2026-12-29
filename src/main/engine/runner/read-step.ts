import { lstat } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { typeOf, checkValue, type Value } from '../../../shared/expression/index.ts';
import { pageRange, STATIC_TYPES } from '../../../shared/pipeline/index.ts';
import { cleanName } from '../actions/index.ts';
import { parseTable, readPdfPages, readWholeContent } from '../content/index.ts';
import { folderFiles } from '../loops/index.ts';
import { assertAllowed } from '../path-check/index.ts';
import type { Pipeline, PipelineNode } from '../pipeline/index.ts';
import { fileValues, render } from '../template/index.ts';
import type { RunScope } from '../variables/index.ts';
import { nameFilter, TOP_ONLY } from '../watcher/index.ts';

export const READ_TYPES: ReadonlySet<string> = new Set([
  'readFile',
  'readTable',
  'listFiles',
  'pdf',
]);

export async function readTarget(
  node: PipelineNode,
  path: string,
  statPath = path,
): Promise<string> {
  if (node.options.source !== 'folder') {
    return path;
  }

  const values = await fileValues(path, statPath);
  const template = String(node.options.name);
  const stem = render(template, { ...values, counter: '' }, '파일 이름');

  return join(String(node.options.folder), cleanName(stem, ''));
}

async function assertReadable(
  target: string,
  content: string,
  allowedDirs: readonly string[],
): Promise<void> {
  await assertAllowed(target, allowedDirs);
  await assertAllowed(content, allowedDirs);

  const stats = await lstat(content);

  if (!stats.isFile()) {
    throw new Error(`일반 파일이 아닙니다: ${content}`);
  }
}

async function readText(
  target: string,
  content: string,
  allowedDirs: readonly string[],
  extension = extname(target).slice(1),
): Promise<string> {
  await assertReadable(target, content, allowedDirs);

  return readWholeContent(content, extension);
}

export function readFileText(
  _node: PipelineNode,
  target: string,
  content: string,
  allowedDirs: readonly string[],
): Promise<string> {
  return readText(target, content, allowedDirs);
}

export async function readTable(
  node: PipelineNode,
  target: string,
  content: string,
  allowedDirs: readonly string[],
): Promise<Map<string, string>[]> {
  const text = await readText(target, content, allowedDirs, '');
  const delimiter = node.options.delimiter === 'tab' ? '\t' : ',';
  const hasHeader = node.options.header !== 'data';

  return parseTable(text, { delimiter, hasHeader });
}

export function listedNames(node: PipelineNode, files: readonly string[]): string[] {
  const patterns = node.options.patterns as string[] | undefined;
  const accepts = nameFilter({ ...TOP_ONLY, patterns });
  const names = files.map((path) => basename(path));

  return names.filter(accepts);
}

export function storeRead(
  pipeline: Pipeline,
  node: PipelineNode,
  value: Value,
  scope: RunScope,
  key = 'into',
): void {
  const name = String(node.options[key]);
  const declaration = pipeline.variables?.[name];

  if (declaration === undefined || STATIC_TYPES[declaration.type] !== typeOf(value)) {
    throw new Error(`읽은 값을 저장할 수 없는 변수입니다: ${name}`);
  }

  checkValue(value);
  scope.variables[name] = value;
}

export async function readPdf(
  pipeline: Pipeline,
  node: PipelineNode,
  target: string,
  content: string,
  allowedDirs: readonly string[],
  scope: RunScope,
): Promise<void> {
  await assertReadable(target, content, allowedDirs);

  const range = pageRange(node.options.pages);
  const { text, pageCount } = await readPdfPages(content, range);

  storeRead(pipeline, node, text, scope);

  if (node.options.pageCountInto !== undefined) {
    storeRead(pipeline, node, pageCount, scope, 'pageCountInto');
  }
}

export async function runReadStep(
  pipeline: Pipeline,
  node: PipelineNode,
  from: string,
  allowedDirs: readonly string[],
  scope: RunScope,
  signal: AbortSignal | undefined,
): Promise<void> {
  if (node.type === 'listFiles') {
    const folder = String(node.options.folder);
    const files = await folderFiles(folder, allowedDirs, () => signal?.aborted === true);

    signal?.throwIfAborted();

    const names = listedNames(node, files);

    storeRead(pipeline, node, names, scope);

    return;
  }

  if (node.type === 'pdf') {
    await readPdf(pipeline, node, from, from, allowedDirs, scope);

    return;
  }

  const target = await readTarget(node, from);
  const read = node.type === 'readTable' ? readTable : readFileText;
  const value = await read(node, target, target, allowedDirs);

  storeRead(pipeline, node, value, scope);
}
