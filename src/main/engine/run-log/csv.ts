import { localDay } from '../../../shared/condition/index.ts';
import { cell } from '../actions/index.ts';
import { MARK, NEWLINE } from '../safe-fs/index.ts';
import type { RunSummary, StoredStatus } from './types.ts';

const HEADERS = ['시작 시각', '파이프라인', '상태', '원래 경로', '현재 경로', '오류'];

const STATUS_LABELS: Record<StoredStatus, string> = {
  running: '실행 중',
  succeeded: '성공',
  failed: '실패',
  undone: '되돌림',
};

function statusLabel({ status, isUnchanged, isPartlyUndone }: RunSummary): string {
  const label = isUnchanged ? '변경 없음' : STATUS_LABELS[status];

  if (isPartlyUndone) {
    return `${label} (일부 되돌림)`;
  }

  return label;
}

function localTime(startedAt: string): string {
  const date = new Date(startedAt);
  const time = date.toTimeString().slice(0, 8);

  return `${localDay(date)} ${time}`;
}

export function runsToCsv(
  runs: readonly RunSummary[],
  pipelineNames: ReadonlyMap<string, string>,
): string {
  const rows = runs.map((run) => [
    localTime(run.startedAt),
    pipelineNames.get(run.pipelineId) ?? '삭제된 파이프라인',
    statusLabel(run),
    run.sourcePath.normalize('NFC'),
    run.currentPath.normalize('NFC'),
    run.error ?? '',
  ]);
  const lines = [HEADERS, ...rows].map((row) => row.map(cell).join(','));

  return `${MARK}${lines.join(NEWLINE)}${NEWLINE}`;
}
