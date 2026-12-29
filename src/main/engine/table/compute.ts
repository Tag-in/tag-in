import type { PipelineNode } from '../pipeline/index.ts';
import { summarizeTable } from './summarize.ts';
import { transformTable } from './transform.ts';
import type { Row } from './types.ts';

export const TABLE_TYPES: ReadonlySet<string> = new Set(['transformTable', 'summarizeTable']);

export function computeTable(node: PipelineNode, path: string, statPath = path): Promise<Row[]> {
  const compute = node.type === 'transformTable' ? transformTable : summarizeTable;

  return compute(node, path, statPath);
}
