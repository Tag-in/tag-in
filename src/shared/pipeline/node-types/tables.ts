import type { NodeType } from '../types.ts';
import { columnProblem, totalProblem } from './problems.ts';

export const TOTAL_METHODS: Record<string, string> = {
  count: '개수',
  sum: '합계',
  avg: '평균',
  min: '최솟값',
  max: '최댓값',
};

export const TABLE_NODE_TYPES: Record<string, NodeType> = {
  transformTable: {
    category: 'variable',
    label: '표 가공',
    outputs: ['out'],
    options: {
      rows: { label: '행 목록', input: 'expression' },
      filter: { label: '거를 조건', input: 'expression', optional: true },
      columns: { label: '열', input: 'extraColumns', optional: true },
      distinct: { label: '중복 기준 열 목록', input: 'expression', optional: true },
      sortBy: { label: '정렬할 열', input: 'outputName', optional: true },
      order: {
        label: '정렬 방향',
        input: 'choice',
        optional: true,
        emptyLabel: '오름차순',
        choices: { desc: '내림차순' },
      },
      compare: {
        label: '비교 방법',
        input: 'choice',
        optional: true,
        emptyLabel: '글자',
        choices: { number: '숫자' },
      },
      into: { label: '결과를 저장할 변수 (목록)', input: 'variable' },
    },
    problem: columnProblem,
  },
  summarizeTable: {
    category: 'variable',
    label: '표 요약',
    outputs: ['out'],
    options: {
      rows: { label: '행 목록', input: 'expression' },
      groupBy: { label: '묶을 열 목록', input: 'expression', optional: true },
      totals: { label: '계산할 값', input: 'totals' },
      into: { label: '결과를 저장할 변수 (목록)', input: 'variable' },
    },
    problem: totalProblem,
  },
};
