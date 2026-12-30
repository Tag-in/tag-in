import { join, relative, sep } from 'node:path';
import { isAppUrl } from './app-url.ts';

function decodedPath(url: string): string | undefined {
  try {
    return decodeURIComponent(new URL(url).pathname);
  } catch {
    return undefined;
  }
}

export function rendererFile(root: string, url: string): string | undefined {
  const pathname = isAppUrl(url) ? decodedPath(url) : undefined;

  if (pathname === undefined || pathname.includes('\0')) {
    return undefined;
  }

  const file = join(root, pathname);
  const [first] = relative(root, file).split(sep);

  return first === '..' ? undefined : file;
}
