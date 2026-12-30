import { extname } from 'node:path';
import { currentRuntime } from '../runtime/index.ts';

const TEMPORARY_EXTENSIONS = new Set(['.crdownload', '.download', '.part', '.tmp']);

function isOfficeLockFile(name: string): boolean {
  const isLibreOfficeLock = name.startsWith('.~lock.') && name.endsWith('#');

  return name.startsWith('~$') || isLibreOfficeLock;
}

export function isTemporaryFile(name: string): boolean {
  if (isOfficeLockFile(name)) {
    return true;
  }

  const extension = extname(name).toLowerCase();
  const { extraTemporaryExtensions } = currentRuntime();

  return TEMPORARY_EXTENSIONS.has(extension) || extraTemporaryExtensions.includes(extension);
}
