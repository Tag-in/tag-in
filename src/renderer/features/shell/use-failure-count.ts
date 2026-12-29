import { useEffect, useState } from 'react';
import type { Snapshot } from '../../../shared/ipc/index.ts';
import { FAILURE_LIMIT, markSeen, readSeenAt, SEEN_KEY } from './failure-count.ts';

export function useFailureCount(
  snapshot: Snapshot | undefined,
  isViewingHistory: boolean,
  load: (query: () => Promise<unknown>) => void,
): number {
  const [found, setFound] = useState({ seenAt: '', count: 0 });
  const version = snapshot?.version;
  const isReady = snapshot !== undefined && snapshot.monitorError === undefined;

  useEffect(() => {
    if (!isViewingHistory) {
      return;
    }

    markSeen(localStorage, new Date());

    return () => {
      markSeen(localStorage, new Date());
    };
  }, [isViewingHistory, version]);

  useEffect(() => {
    if (!isReady || isViewingHistory) {
      return;
    }

    const seenAt = readSeenAt(localStorage, new Date());

    load(async () => {
      const runs = await window.tagIn.listRuns(FAILURE_LIMIT, { status: 'failed', since: seenAt });

      setFound({ seenAt, count: runs.length });
    });
  }, [isReady, isViewingHistory, version, load]);

  if (isViewingHistory || found.seenAt !== localStorage.getItem(SEEN_KEY)) {
    return 0;
  }

  return found.count;
}
