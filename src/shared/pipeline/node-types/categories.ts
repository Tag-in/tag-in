import type { NodeCategory } from '../types.ts';

export const NODE_CATEGORIES: Record<NodeCategory, string> = {
  branch: '분기',
  flow: '반복·흐름',
  variable: '변수',
  organize: '정리',
  convert: '변환',
  file: '파일 읽기·쓰기',
  record: '알림·기록',
  external: '외부 프로그램',
};
