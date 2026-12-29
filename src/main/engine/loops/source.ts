import { lstat, opendir } from 'node:fs/promises';
import { join } from 'node:path';
import { COLLECTION_LIMIT, type Value } from '../../../shared/expression/index.ts';
import { assertAllowed } from '../path-check/index.ts';
import type { PipelineNode } from '../pipeline/index.ts';
import { codeOf } from '../safe-fs/index.ts';
import { evaluateForFile } from '../template/index.ts';

export interface IterationSource {
  next(): Promise<Value | undefined>;
  folder: boolean;
}

export async function hasFile(path: string): Promise<boolean> {
  try {
    const stats = await lstat(path);

    return stats.isFile();
  } catch (error) {
    if (codeOf(error) === 'ENOENT') {
      return false;
    }

    throw error;
  }
}

export async function folderFiles(
  path: string,
  allowedDirs: readonly string[],
  isStopped: () => boolean,
): Promise<string[]> {
  await assertAllowed(path, allowedDirs);

  const directory = await opendir(path);
  const files: string[] = [];

  for await (const entry of directory) {
    if (isStopped()) {
      break;
    }

    if (entry.isFile()) {
      files.push(join(path, entry.name));

      if (files.length > COLLECTION_LIMIT) {
        throw new Error(`한 폴더에서는 파일을 ${COLLECTION_LIMIT}개까지 다룰 수 있습니다`);
      }
    }
  }

  return files.sort();
}

const RANGE_LABELS = { from: '시작값', to: '끝값', step: '증가량' };

export async function loopList(
  node: PipelineNode,
  path: string,
  statPath = path,
): Promise<Value[]> {
  const list = await evaluateForFile(String(node.options.list), path, '목록 식', statPath);

  if (!Array.isArray(list)) {
    throw new Error('목록 반복에는 목록 값이 필요합니다');
  }

  return list;
}

type RangeKey = keyof typeof RANGE_LABELS;

function rangeValue(
  node: PipelineNode,
  key: RangeKey,
  path: string,
  statPath: string,
): Promise<Value> {
  const source = String(node.options[key] ?? '1');

  return evaluateForFile(source, path, RANGE_LABELS[key], statPath);
}

function finiteNumber(value: Value): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('숫자 범위에는 유한한 숫자가 필요합니다');
  }

  return value;
}

export async function rangeNumber(
  node: PipelineNode,
  key: RangeKey,
  path: string,
  statPath = path,
): Promise<number> {
  return finiteNumber(await rangeValue(node, key, path, statPath));
}

export function assertStride(start: number, stride: number): void {
  if (stride === 0 || start + stride === start) {
    throw new Error('숫자 범위의 증가량은 시작값을 바꿀 수 있어야 합니다');
  }
}

export async function loopCondition(
  node: PipelineNode,
  path: string,
  statPath = path,
): Promise<boolean> {
  const source = String(node.options.condition);
  const condition = await evaluateForFile(source, path, '반복 조건', statPath);

  if (typeof condition !== 'boolean') {
    throw new Error('반복 조건은 참 또는 거짓이어야 합니다');
  }

  return condition;
}

export async function iterationSource(
  node: PipelineNode,
  path: string,
  statPath: string,
  listFolder: (path: string) => Promise<string[]>,
): Promise<IterationSource> {
  const { options } = node;

  if (options.source === 'folder') {
    const files = await listFolder(String(options.folder));
    const entries = files.values();

    return { folder: true, next: async () => entries.next().value };
  }

  if (options.source === 'list') {
    const list = await loopList(node, path, statPath);
    const entries = list.values();

    return { folder: false, next: async () => entries.next().value };
  }

  const from = await rangeValue(node, 'from', path, statPath);
  const to = await rangeValue(node, 'to', path, statPath);
  const step = await rangeValue(node, 'step', path, statPath);
  const start = finiteNumber(from);
  const end = finiteNumber(to);
  const stride = finiteNumber(step);

  assertStride(start, stride);

  let index = 0;

  return {
    folder: false,
    async next() {
      const value = start + stride * index;
      const within = stride > 0 ? value < end : value > end;

      if (!within) {
        return undefined;
      }

      index += 1;

      return value;
    },
  };
}
