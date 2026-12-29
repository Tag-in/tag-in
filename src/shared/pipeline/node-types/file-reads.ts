import type { NodeType } from '../types.ts';

export const FILE_READ_TYPES: Record<string, NodeType> = {
  readFile: {
    category: 'file',
    label: '파일 읽기',
    outputs: ['out'],
    options: {
      source: {
        label: '읽을 대상',
        input: 'choice',
        choices: { current: '현재 파일', folder: '폴더의 파일' },
      },
      folder: {
        label: '읽을 폴더',
        input: 'folder',
        shownWhen: { key: 'source', values: ['folder'] },
      },
      name: {
        label: '파일 이름',
        input: 'outputName',
        shownWhen: { key: 'source', values: ['folder'] },
      },
      into: { label: '내용을 저장할 변수 (텍스트)', input: 'variable' },
    },
  },
  readTable: {
    category: 'file',
    label: '표 읽기',
    outputs: ['out'],
    options: {
      source: {
        label: '읽을 대상',
        input: 'choice',
        choices: { current: '현재 파일', folder: '폴더의 파일' },
      },
      folder: {
        label: '읽을 폴더',
        input: 'folder',
        shownWhen: { key: 'source', values: ['folder'] },
      },
      name: {
        label: '파일 이름',
        input: 'outputName',
        shownWhen: { key: 'source', values: ['folder'] },
      },
      delimiter: {
        label: '구분 글자',
        input: 'choice',
        optional: true,
        emptyLabel: '쉼표',
        choices: { tab: '탭' },
      },
      header: {
        label: '첫 줄',
        input: 'choice',
        optional: true,
        emptyLabel: '열 이름으로 쓰기',
        choices: { data: '데이터로 읽기' },
      },
      into: { label: '행을 저장할 변수 (목록)', input: 'variable' },
    },
  },
  pdf: {
    category: 'file',
    label: 'PDF 읽기',
    outputs: ['out'],
    options: {
      pages: { label: '쪽 범위', input: 'pageRange', optional: true },
      into: { label: '글자를 저장할 변수 (텍스트)', input: 'variable' },
      pageCountInto: { label: '쪽수를 저장할 변수 (숫자)', input: 'variable', optional: true },
    },
  },
  listFiles: {
    category: 'file',
    label: '파일 목록',
    outputs: ['out'],
    options: {
      folder: { label: '나열할 폴더', input: 'folder' },
      patterns: { label: '파일 이름 패턴', input: 'patterns', optional: true },
      into: { label: '목록을 저장할 변수 (목록)', input: 'variable' },
    },
  },
};
