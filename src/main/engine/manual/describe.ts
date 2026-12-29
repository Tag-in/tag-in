import { basename } from 'node:path';
import type { SkippedPath } from './types.ts';

const SHOWN_LIMIT = 3;

export function describeSkipped(queuedCount: number, skipped: readonly SkippedPath[]): string {
  const shown = skipped.slice(0, SHOWN_LIMIT);
  const reasons = shown.map(({ path, reason }) => `${basename(path)}(${reason})`);
  const rest = skipped.length - shown.length;
  const suffix = rest > 0 ? ` 외 ${rest}개` : '';
  const queued = `파일 ${queuedCount}개를 대기열에 넣었습니다.`;

  return `${queued} ${skipped.length}개는 실행하지 않았습니다: ${reasons.join(', ')}${suffix}`;
}
