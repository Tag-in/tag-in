import type { Value } from '../../../shared/expression/index.ts';

export type Row = Map<string, Value>;

export interface NumberedRow {
  line: number;
  row: Row;
}
