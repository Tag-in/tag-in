import type { NodeType } from '../types.ts';
import { recordProblem } from './problems.ts';

export const RECORD_TYPES: Record<string, NodeType> = {
  notify: {
    category: 'record',
    label: '알림',
    outputs: ['out'],
    options: { message: { label: '문구', input: 'outputName' } },
  },
  appendRecord: {
    category: 'record',
    label: '목록에 기록',
    outputs: ['out'],
    options: {
      folder: { label: '기록할 폴더', input: 'folder' },
      name: { label: 'CSV 파일 이름', input: 'outputName' },
      columns: { label: '기록할 열', input: 'columns' },
      extraColumns: { label: '추가 열', input: 'extraColumns', optional: true },
    },
    problem: recordProblem,
  },
  open: {
    category: 'record',
    label: '열기',
    outputs: ['out'],
    options: {},
  },
  log: {
    category: 'record',
    label: '기록 남기기',
    outputs: ['out'],
    options: { message: { label: '메시지', input: 'outputName' } },
  },
};
