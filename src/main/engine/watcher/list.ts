import type { Dirent } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { folderFilter } from './folder-filter.ts';
import { nameFilter } from './name-filter.ts';
import { isSystemFile } from './system-file.ts';
import { isTemporaryFile } from './temporary-file.ts';
import type { FolderScope } from './types.ts';

const UNREADABLE_CODES = ['ENOENT', 'EPERM', 'EACCES'];

export const TOP_ONLY: FolderScope = { depth: 0, destinations: [] };

export function isCandidate(name: string): boolean {
  return !isSystemFile(name) && !isTemporaryFile(name);
}

function sortKey(entry: Dirent): string {
  return entry.isDirectory() ? `${entry.name}${sep}` : entry.name;
}

function inPathOrder(first: Dirent, second: Dirent): number {
  return sortKey(first) < sortKey(second) ? -1 : 1;
}

async function* walk(
  folder: string,
  scope: FolderScope,
  order?: (first: Dirent, second: Dirent) => number,
): AsyncGenerator<string> {
  const isSkipped = await folderFilter(folder, scope.destinations);
  const accepts = nameFilter(scope);

  async function* collect(directory: string, level: number): AsyncGenerator<string> {
    const location = join(folder, directory);
    const entries = await readdir(location, { withFileTypes: true }).catch((error) => {
      if (level > 0 && UNREADABLE_CODES.includes(error.code)) {
        return [];
      }

      throw error;
    });

    if (order !== undefined) {
      entries.sort(order);
    }

    for (const entry of entries) {
      const { name } = entry;

      if (entry.isFile() && isCandidate(name) && accepts(name)) {
        yield join(location, name);
      }

      if (!entry.isDirectory() || level >= scope.depth) {
        continue;
      }

      const child = join(directory, name);

      if (!isSkipped(child)) {
        yield* collect(child, level + 1);
      }
    }
  }

  yield* collect('', 0);
}

export function walkCandidates(folder: string, scope = TOP_ONLY): AsyncGenerator<string> {
  return walk(folder, scope, inPathOrder);
}

export async function listCandidates(folder: string, scope = TOP_ONLY): Promise<string[]> {
  const files: string[] = [];

  for await (const path of walk(folder, scope)) {
    files.push(path);
  }

  return files;
}
