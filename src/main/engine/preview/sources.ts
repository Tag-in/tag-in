import { lstat } from 'node:fs/promises';
import { watchScope } from '../../../shared/pipeline/index.ts';
import { assertAllowed } from '../path-check/index.ts';
import type { Pipeline } from '../pipeline/index.ts';
import { listCandidates, walkCandidates } from '../watcher/index.ts';

export async function listSources(
  pipeline: Pipeline,
  allowedDirs: readonly string[],
): Promise<string[]> {
  const scope = watchScope(pipeline);

  if (scope.folder === '') {
    return [];
  }

  await assertAllowed(scope.folder, allowedDirs);

  const candidates = await listCandidates(scope.folder, scope);
  const sources: string[] = [];

  for (const candidate of candidates.sort()) {
    const { size } = await lstat(candidate);

    if (size > 0) {
      sources.push(candidate);
    }
  }

  return sources;
}

export async function firstSource(
  pipeline: Pipeline,
  allowedDirs: readonly string[],
): Promise<string | undefined> {
  const scope = watchScope(pipeline);

  if (scope.folder === '') {
    return undefined;
  }

  await assertAllowed(scope.folder, allowedDirs);

  for await (const candidate of walkCandidates(scope.folder, scope)) {
    const { size } = await lstat(candidate);

    if (size > 0) {
      return candidate;
    }
  }

  return undefined;
}
