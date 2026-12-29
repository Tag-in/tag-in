import type { FilePreview } from '../preview/index.ts';

export interface GateMetrics {
  tested: number;
  failed: number;
  trashed: number;
  unchanged: number;
  collided: number;
  limited: number;
  flooded: number;
  maxIterationsObserved: number;
  failuresByNode: Map<string, number>;
}

export const RESULT_FILE_LIMIT = 100;

const CREATING_OPERATIONS: ReadonlySet<string> = new Set([
  'writeFile',
  'writeTable',
  'copy',
  'zip',
  'convertEncoding',
  'imageConvert',
  'imageResize',
  'stripMetadata',
]);

function isFlooded(file: FilePreview): boolean {
  const created = file.steps.filter((step) => {
    return CREATING_OPERATIONS.has(step.operation) && step.failedNodeId === undefined;
  });

  return created.length > RESULT_FILE_LIMIT;
}

function isTrashed(file: FilePreview): boolean {
  return (
    file.error === undefined &&
    file.steps.some((step) => step.operation === 'trash' && step.failedNodeId === undefined)
  );
}

function isUnchanged(file: FilePreview): boolean {
  if (file.error !== undefined || isTrashed(file)) {
    return false;
  }

  return !(file.changed ?? file.steps.some((step) => step.to !== file.source));
}

export function measure(files: readonly FilePreview[]): GateMetrics {
  const metrics: GateMetrics = {
    tested: files.length,
    failed: 0,
    trashed: 0,
    unchanged: 0,
    collided: 0,
    limited: 0,
    flooded: 0,
    maxIterationsObserved: 0,
    failuresByNode: new Map(),
  };

  for (const file of files) {
    metrics.maxIterationsObserved = Math.max(metrics.maxIterationsObserved, file.iterations ?? 0);

    if (file.error !== undefined) {
      metrics.failed += 1;

      if (file.failedNodeId !== undefined) {
        const count = metrics.failuresByNode.get(file.failedNodeId) ?? 0;

        metrics.failuresByNode.set(file.failedNodeId, count + 1);
      }
    }

    if (isTrashed(file)) {
      metrics.trashed += 1;
    }

    if (isUnchanged(file)) {
      metrics.unchanged += 1;
    }

    if (file.reachedLimit === true) {
      metrics.limited += 1;
    }

    if (isFlooded(file)) {
      metrics.flooded += 1;
    }

    if (file.collided === true) {
      metrics.collided += 1;
    }
  }

  return metrics;
}
