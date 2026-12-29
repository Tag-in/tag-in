import { dirname } from 'node:path';
import { COLLECTION_LIMIT } from '../../../shared/expression/index.ts';
import { folderFiles } from '../loops/index.ts';
import { lstat } from 'node:fs/promises';
import { pathKey } from '../path-check/index.ts';
import { codeOf, type Candidate } from '../safe-fs/index.ts';

async function existsOnDisk(path: string): Promise<boolean> {
  try {
    await lstat(path);

    return true;
  } catch (error) {
    if (codeOf(error) === 'ENOENT') {
      return false;
    }

    throw error;
  }
}

export class VirtualFiles {
  private readonly occupied = new Map<string, { path: string; original?: string }>();

  private readonly vacated = new Set<string>();

  private readonly journal: string[] = [];

  private readonly appended = new Map<string, string>();

  collisions = 0;

  mark(): number {
    return this.journal.length;
  }

  async append(path: string): Promise<void> {
    const key = await pathKey(path);

    this.journal.push(key);
    this.appended.set(key, path);
  }

  async isAppended(path: string): Promise<boolean> {
    const key = await pathKey(path);

    return this.appended.has(key);
  }

  async isVirtual(path: string, mark: number): Promise<boolean> {
    const key = await pathKey(path);

    return this.occupied.has(key) || this.journal.slice(mark).includes(key);
  }

  async isListingChanged(folder: string, mark: number): Promise<boolean> {
    const folderKey = await pathKey(folder);

    if (this.journal.slice(mark).some((key) => dirname(key) === folderKey)) {
      return true;
    }

    for (const [key, appendedPath] of this.appended) {
      if (dirname(key) === folderKey && !(await existsOnDisk(appendedPath))) {
        return true;
      }
    }

    return false;
  }

  async isGone(path: string): Promise<boolean> {
    const key = await pathKey(path);

    return this.vacated.has(key);
  }

  async freePath(candidate: Candidate, movingFrom?: string): Promise<string> {
    const movingKey = movingFrom === undefined ? undefined : await pathKey(movingFrom);

    for (let number = 0; ; number++) {
      const path = candidate(number);
      const key = await pathKey(path);

      if (key === movingKey || !(await this.isTaken(path, key))) {
        return path;
      }

      if (number === 0) {
        this.collisions += 1;
      }
    }
  }

  async add(path: string, original?: string): Promise<void> {
    const key = await pathKey(path);

    this.journal.push(key);
    this.vacated.delete(key);
    this.occupied.set(key, { path, original });
  }

  async originalOf(path: string): Promise<string> {
    const key = await pathKey(path);

    return this.occupied.get(key)?.original ?? path;
  }

  async folder(
    path: string,
    allowedDirs: readonly string[],
    isStopped: () => boolean,
  ): Promise<string[]> {
    const disk = await folderFiles(path, allowedDirs, isStopped);
    const folderKey = await pathKey(path);
    const files = new Set(disk);

    for (const item of this.occupied.values()) {
      if (item.original !== undefined && (await pathKey(dirname(item.path))) === folderKey) {
        files.add(item.path);
      }
    }

    if (files.size > COLLECTION_LIMIT) {
      throw new Error(`한 폴더에서는 파일을 ${COLLECTION_LIMIT}개까지 다룰 수 있습니다`);
    }

    return [...files].sort();
  }

  async remove(path: string): Promise<void> {
    const key = await pathKey(path);

    this.journal.push(key);
    this.occupied.delete(key);
    this.vacated.add(key);
  }

  private async isTaken(path: string, key: string): Promise<boolean> {
    if (this.occupied.has(key)) {
      return true;
    }

    if (this.vacated.has(key)) {
      return false;
    }

    return existsOnDisk(path);
  }
}
