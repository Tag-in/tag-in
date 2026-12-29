import type { NodeType } from '../types.ts';
import { BRANCH_TYPES } from './branches.ts';
import { COMMAND_TYPES } from './commands.ts';
import { CONTROL_TYPES } from './control.ts';
import { FILE_ACTION_TYPES } from './file-actions.ts';
import { FILE_READ_TYPES } from './file-reads.ts';
import { LOOP_TYPES } from './loops.ts';
import { RECORD_TYPES } from './records.ts';
import { VARIABLE_TYPES } from './variables.ts';
import { TABLE_NODE_TYPES } from './tables.ts';
import { TRIGGER_TYPES } from './triggers.ts';

const actionTypes = {
  ...VARIABLE_TYPES,
  ...TABLE_NODE_TYPES,
  ...BRANCH_TYPES,
  ...FILE_READ_TYPES,
  ...FILE_ACTION_TYPES,
  ...RECORD_TYPES,
  ...COMMAND_TYPES,
  ...LOOP_TYPES,
  ...CONTROL_TYPES,
};

export const NODE_TYPES: Record<string, NodeType> = {
  ...TRIGGER_TYPES,
  ...Object.fromEntries(
    Object.entries(actionTypes).map(([type, definition]) => [
      type,
      {
        ...definition,
        options: {
          ...definition.options,
          ...(type === 'break' || type === 'continue'
            ? {}
            : { retry: { label: '자동 재시도', input: 'retry', optional: true } }),
        },
      },
    ]),
  ),
};
