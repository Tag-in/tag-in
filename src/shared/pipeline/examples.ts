import { UNSET_FOLDER } from './share.ts';
import type { Pipeline, PipelineEdge, PipelineNode, VariableDeclaration } from './types.ts';

export interface PipelineExample {
  key: string;
  description: string;
  pipeline: Pipeline;
}

function node(
  id: string,
  type: string,
  options: Record<string, unknown>,
  column: number,
): PipelineNode {
  return { id, type, options, position: { x: column, y: 0 } };
}

function watchNode(options: Record<string, unknown> = {}): PipelineNode {
  return node('watch', 'watch', { folder: UNSET_FOLDER, ...options }, 0);
}

function edge(from: string, to: string, fromPort = 'out'): PipelineEdge {
  return { from, fromPort, to };
}

function chain(...ids: string[]): PipelineEdge[] {
  return ids.slice(1).map((id, index) => edge(ids[index], id));
}

function textVariable(): VariableDeclaration {
  return { type: 'text', initial: '' };
}

function example(
  name: string,
  nodes: PipelineNode[],
  edges: PipelineEdge[],
  variables?: Pipeline['variables'],
): Pipeline {
  const pipeline: Pipeline = { schemaVersion: 1, id: 'example', name, nodes, edges };

  if (variables !== undefined) {
    pipeline.variables = variables;
  }

  return pipeline;
}

function photoWorkFolder(step: string) {
  return { folder: UNSET_FOLDER, subfolder: `중간 파일/${step}` };
}

function photoDateFolder() {
  return { folder: UNSET_FOLDER, subfolder: '${shotYear}/${shotMonth}' };
}

const TORRENT_RULE = { op: 'match', field: 'extension', cmp: 'is', value: 'torrent' };

const UNFINISHED_OR_SYSTEM_RULE = {
  op: 'or',
  rules: [
    { op: 'match', field: 'size', cmp: 'atMost', value: 0 },
    { op: 'match', field: 'name', cmp: 'regex', value: '^\\.' },
    { op: 'match', field: 'name', cmp: 'wildcard', value: 'desktop.ini' },
    { op: 'match', field: 'name', cmp: 'wildcard', value: 'thumbs.db' },
    ...['crdownload', 'download', 'part', 'tmp'].map((value) => {
      return { op: 'match', field: 'extension', cmp: 'is', value };
    }),
  ],
};

const INSTALLER_RULE = {
  op: 'or',
  rules: ['dmg', 'pkg', 'exe', 'msi'].map((value) => {
    return { op: 'match', field: 'extension', cmp: 'is', value };
  }),
};

export const PIPELINE_EXAMPLES: readonly PipelineExample[] = [
  {
    key: 'photos',
    description:
      '사진을 JPG로 바꿔 줄이고 촬영 정보를 지운 뒤, 찍은 해와 달 폴더로 옮기고 복사본을 만듭니다',
    pipeline: example(
      '사진 정리',
      [
        watchNode(),
        node(
          'photo',
          'condition',
          { rule: { op: 'match', field: 'kind', cmp: 'is', value: '이미지' } },
          200,
        ),
        node('year', 'set', { name: 'shotYear', operation: 'assign', value: 'takenYear' }, 400),
        node('month', 'set', { name: 'shotMonth', operation: 'assign', value: 'takenMonth' }, 600),
        node('convert', 'imageConvert', { ...photoWorkFolder('변환'), format: 'jpeg' }, 800),
        node('resize', 'imageResize', { ...photoWorkFolder('크기'), longSide: '2560' }, 1000),
        node('strip', 'stripMetadata', photoWorkFolder('정보 삭제'), 1200),
        node('move', 'move', photoDateFolder(), 1400),
        node('backup', 'copy', photoDateFolder(), 1600),
      ],
      [
        edge('watch', 'photo'),
        edge('photo', 'year', 'true'),
        ...chain('year', 'month', 'convert', 'resize', 'strip', 'move', 'backup'),
      ],
      { shotYear: textVariable(), shotMonth: textVariable() },
    ),
  },
  {
    key: 'downloads',
    description:
      'torrent 파일은 휴지통에 버리고, 설치 파일은 따로, 나머지는 종류별 폴더로 옮깁니다',
    pipeline: example(
      '다운로드 정리',
      [
        watchNode({ stableMs: 5000 }),
        node('torrent', 'condition', { rule: TORRENT_RULE }, 200),
        node('discard', 'trash', { only: TORRENT_RULE }, 400),
        node(
          'sort',
          'switch',
          { cases: [{ id: 'case-1', name: '설치 파일', rule: INSTALLER_RULE }] },
          400,
        ),
        node('installer', 'move', { folder: UNSET_FOLDER, subfolder: '설치 파일' }, 600),
        node('move', 'move', { folder: UNSET_FOLDER, subfolder: '${kind}' }, 600),
      ],
      [
        edge('watch', 'torrent'),
        edge('torrent', 'discard', 'true'),
        edge('torrent', 'sort', 'false'),
        edge('sort', 'installer', 'case-1'),
        edge('sort', 'move', 'else'),
      ],
    ),
  },
  {
    key: 'receipts',
    description: 'PDF 영수증에서 결제일이나 거래일을 읽어 "영수증 날짜"로 이름을 바꿉니다',
    pipeline: example(
      '영수증 이름 변경',
      [
        watchNode(),
        node(
          'pdfOnly',
          'condition',
          { rule: { op: 'match', field: 'extension', cmp: 'is', value: 'pdf' } },
          200,
        ),
        node(
          'date',
          'extract',
          {
            source: 'content',
            pattern: '(?:결제일|거래일)\\D{0,10}?(?<결제일>20\\d{2}[-./]\\d{2}[-./]\\d{2})',
          },
          400,
        ),
        node(
          'title',
          'set',
          { name: 'receiptName', operation: 'assign', value: '"영수증 " + 결제일' },
          600,
        ),
        node('rename', 'rename', { template: '${receiptName}' }, 800),
      ],
      [
        edge('watch', 'pdfOnly'),
        edge('pdfOnly', 'date', 'true'),
        edge('date', 'title', 'found'),
        edge('title', 'rename'),
      ],
      { receiptName: textVariable() },
    ),
  },
  {
    key: 'duplicates',
    description:
      '직접 실행합니다. 반복 폴더와 비교 폴더를 같은 폴더로 고르세요. 내용이 같은 파일은 하나만 남기고 휴지통에 버리며, 빈 파일·숨김 파일·다운로드 중인 파일은 건드리지 않습니다',
    pipeline: example(
      '중복 파일 정리',
      [
        node('manual', 'manual', {}, 0),
        node(
          'each',
          'forEach',
          { source: 'folder', folder: UNSET_FOLDER, itemName: 'item', indexName: 'index' },
          200,
        ),
        node('skip', 'condition', { rule: UNFINISHED_OR_SYSTEM_RULE }, 400),
        node('compare', 'duplicate', { folder: UNSET_FOLDER }, 600),
        node('discard', 'trash', {}, 800),
      ],
      [
        edge('manual', 'each'),
        edge('each', 'skip', 'body'),
        edge('skip', 'compare', 'false'),
        edge('compare', 'discard', 'duplicate'),
      ],
    ),
  },
];
