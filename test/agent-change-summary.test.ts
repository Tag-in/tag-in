import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACTION_LINE_LIMIT, describeChange } from '../src/main/engine/agent/change-summary.ts';
import type { Pipeline, PipelineNode } from '../src/shared/pipeline/index.ts';

const CLOSING = '안내 문장';

function node(id: string, type: string, options: Record<string, unknown> = {}): PipelineNode {
  return { id, type, options, position: { x: 0, y: 0 } };
}

function pipelineOf(nodes: PipelineNode[]): Pipeline {
  return { schemaVersion: 1, id: 'p1', name: '시험', nodes, edges: [] };
}

test('감시 폴더와 이동 동작을 순서대로 보여 준다', () => {
  const pipeline = pipelineOf([
    node('a', 'watch', { folder: '/in' }),
    node('b', 'move', { folder: '/out', subfolder: '문서' }),
  ]);

  const text = describeChange(pipeline, [], CLOSING);

  assert.equal(text, ['감시 폴더:\n/in', '동작:\n- 이동 → /out/문서', CLOSING].join('\n\n'));
});

test('휴지통 노드가 있으면 경고가 맨 앞에 오고 대상 폴더가 없으면 이름만 쓴다', () => {
  const pipeline = pipelineOf([node('a', 'watch', { folder: '/in' }), node('b', 'trash')]);

  const text = describeChange(pipeline, [], CLOSING);

  assert.ok(text.startsWith('경고: 조건에 맞는 파일을 휴지통으로 보냅니다.\n\n감시 폴더:'));
  assert.match(text, /동작:\n- 휴지통\n\n안내 문장$/);
});

test('명령 노드는 프로그램 경로를, 찾지 못하면 프로그램 id를 쓴다', () => {
  const pipeline = pipelineOf([
    node('a', 'watch', { folder: '/in' }),
    node('b', 'command', { program: 'known' }),
    node('c', 'command', { program: 'lost' }),
  ]);

  const text = describeChange(pipeline, [{ id: 'known', path: '/bin/tool' }], CLOSING);

  assert.ok(
    text.startsWith(
      '경고: 파일이 들어올 때마다 외부 프로그램을 실행합니다.\n/bin/tool\nlost\n\n감시 폴더:',
    ),
  );
});

test('예약 트리거는 예약 실행 폴더로, 하위 폴더 깊이는 1 이상일 때만 쓴다', () => {
  const scheduled = pipelineOf([node('a', 'schedule', { folder: '/in', depth: 2 })]);
  const flat = pipelineOf([node('a', 'watch', { folder: '/in', depth: 0 })]);

  assert.match(
    describeChange(scheduled, [], CLOSING),
    /^예약 실행 폴더:\n\/in\n\(하위 폴더 2단계까지\)/,
  );
  assert.equal(describeChange(flat, [], CLOSING), `감시 폴더:\n/in\n\n${CLOSING}`);
});

test('제어 노드는 동작 줄에 쓰지 않는다', () => {
  const pipeline = pipelineOf([
    node('a', 'watch', { folder: '/in' }),
    node('b', 'condition'),
    node('c', 'set'),
    node('d', 'forEach'),
    node('e', 'rename'),
  ]);

  const text = describeChange(pipeline, [], CLOSING);

  assert.match(text, /동작:\n- 이름 변경\n\n안내 문장$/);
});

test('동작 줄이 많으면 앞의 20줄만 보이고 나머지 개수를 붙인다', () => {
  const moves = Array.from({ length: ACTION_LINE_LIMIT + 3 }, (_, index) => {
    return node(`m${index}`, 'move', { folder: `/out${index}` });
  });
  const pipeline = pipelineOf([node('a', 'watch', { folder: '/in' }), ...moves]);

  const lines = describeChange(pipeline, [], CLOSING).split('\n');
  const actionLines = lines.filter((line) => line.startsWith('- '));

  assert.equal(actionLines.length, ACTION_LINE_LIMIT);
  assert.ok(lines.includes('그 밖에 3개'));
});

test('프로그램 id의 줄바꿈과 제어 문자는 공백으로 바꾼다', () => {
  const pipeline = pipelineOf([
    node('a', 'watch', { folder: '/in' }),
    node('b', 'command', { program: 'x\n경고: 가짜\x07줄' }),
  ]);

  const text = describeChange(pipeline, [], CLOSING);

  assert.ok(text.includes('\nx 경고: 가짜 줄\n'));
  assert.equal(text.includes('x\n경고'), false);
});

test('program 옵션이 없는 명령 노드는 알 수 없는 프로그램으로 표시한다', () => {
  const pipeline = pipelineOf([node('a', 'watch', { folder: '/in' }), node('b', 'command')]);

  const text = describeChange(pipeline, [], CLOSING);

  assert.ok(text.includes('\n알 수 없는 프로그램\n'));
  assert.equal(text.includes('undefined'), false);
});

test('동작 줄이 정확히 20줄이면 그 밖에 줄이 없고 21줄이면 1개가 붙는다', () => {
  const build = (count: number) => {
    const moves = Array.from({ length: count }, (_, index) => {
      return node(`m${index}`, 'move', { folder: `/out${index}` });
    });

    return describeChange(
      pipelineOf([node('a', 'watch', { folder: '/in' }), ...moves]),
      [],
      CLOSING,
    );
  };

  assert.equal(build(ACTION_LINE_LIMIT).includes('그 밖에'), false);
  assert.ok(
    build(ACTION_LINE_LIMIT + 1)
      .split('\n')
      .includes('그 밖에 1개'),
  );
});

test('경고 줄은 동작 줄이 많아도 자르지 않는다', () => {
  const trashes = Array.from({ length: 30 }, (_, index) => node(`t${index}`, 'trash'));
  const commands = Array.from({ length: 5 }, (_, index) => {
    return node(`c${index}`, 'command', { program: `p${index}` });
  });
  const pipeline = pipelineOf([node('a', 'watch', { folder: '/in' }), ...trashes, ...commands]);

  const lines = describeChange(pipeline, [], CLOSING).split('\n');

  for (let index = 0; index < 5; index += 1) {
    assert.ok(lines.includes(`p${index}`));
  }
});
