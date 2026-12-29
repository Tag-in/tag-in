import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { nodeReadsContent } from '../src/main/app/content-reads.ts';
import { runChecks } from '../src/shared/pipeline/index.ts';
import { parsePipeline } from '../src/main/engine/pipeline/index.ts';
import { previewPipeline } from '../src/main/engine/preview/index.ts';
import { openRunLog } from '../src/main/engine/run-log/index.ts';
import { retryRun, runPipeline } from '../src/main/engine/runner/index.ts';

type Step = [type: string, options: Record<string, unknown>];

const VARIABLES = {
  rows: { type: 'list', initial: [] },
  summary: { type: 'list', initial: [] },
};

const READ: Step = ['readTable', { source: 'current', into: 'rows' }];

const SUMMARY_TOTALS = [
  { method: 'count', header: '건수' },
  { method: 'sum', column: '금액', header: '합계' },
  { method: 'avg', column: '금액', header: '평균' },
  { method: 'min', column: '금액', header: '최소' },
  { method: 'max', column: '금액', header: '최대' },
];

const CSV = [
  '날짜,금액',
  '2026-02-03,"1,000"',
  '2026-01-10,200',
  '2026-02-03,"1,000"',
  '2026-01-20,',
  '2026-03-01,5',
  '',
].join('\n');

function transform(options: Record<string, unknown>): Step {
  return ['transformTable', { rows: 'rows', into: 'rows', ...options }];
}

function summarize(options: Record<string, unknown>): Step {
  return ['summarizeTable', { rows: 'rows', into: 'summary', ...options }];
}

function writing(folder: string, rows: string): Step {
  return ['writeTable', { folder, name: 'result.csv', rows }];
}

function pipelineOf(steps: Step[]) {
  const position = { x: 0, y: 0 };
  const nodes = [['manual', {}] as Step, ...steps].map(([type, options], index) => {
    return { id: `n${index}`, type, options, position };
  });
  const edges = nodes.slice(1).map((node, index) => {
    return { from: nodes[index].id, fromPort: 'out', to: node.id };
  });

  return parsePipeline({
    schemaVersion: 1,
    id: 'pipeline',
    name: '시험',
    nodes,
    edges,
    variables: VARIABLES,
  });
}

function isBlocked(step: Step): boolean {
  try {
    return runChecks(pipelineOf([step]), { programIds: new Set() }).length > 0;
  } catch {
    return true;
  }
}

function setup(context: TestContext, text = CSV) {
  const root = mkdtempSync(join(tmpdir(), 'tag-in-transform-'));
  const source = join(root, 'sample.csv');
  const result = join(root, 'result.csv');
  const log = openRunLog(join(root, 'log.db'));

  writeFileSync(source, text);
  context.after(() => {
    log.close();
    rmSync(root, { recursive: true, force: true });
  });

  return { root, source, result, log };
}

test('월 열을 만들고 요약해 월별 합계 파일을 반복 없이 만든다', async (context) => {
  const { root, source, result, log } = setup(context);
  const pipeline = pipelineOf([
    READ,
    transform({
      columns: [
        { header: '월', value: '${substr(row["날짜"], 0, 7)}' },
        { header: '금액', value: '${row["금액"]}' },
      ],
      sortBy: '월',
    }),
    summarize({ groupBy: '["월"]', totals: SUMMARY_TOTALS }),
    writing(root, 'summary'),
  ]);
  const [preview] = await previewPipeline(pipeline, [source], [root]);
  const run = await runPipeline(pipeline, source, [root], log);

  assert.equal(preview.error, undefined);
  assert.equal(run.error, undefined);
  assert.equal(
    readFileSync(result, 'utf8'),
    [
      '월,건수,합계,평균,최소,최대',
      '2026-01,2,200,200,200,200',
      '2026-02,2,2000,1000,1000,1000',
      '2026-03,1,5,5,5,5',
      '',
    ].join('\r\n'),
  );
});

test('거르고 중복을 지우고 숫자로 내림차순 정렬하며 빈 칸은 뒤에 둔다', async (context) => {
  const { root, source, result, log } = setup(context);
  const pipeline = pipelineOf([
    READ,
    transform({
      filter: 'row["날짜"] != "2026-03-01"',
      distinct: '["날짜", "금액"]',
      sortBy: '금액',
      order: 'desc',
      compare: 'number',
    }),
    writing(root, 'rows'),
  ]);
  const run = await runPipeline(pipeline, source, [root], log);

  assert.equal(run.error, undefined);
  assert.equal(
    readFileSync(result, 'utf8'),
    '날짜,금액\r\n2026-02-03,"1,000"\r\n2026-01-10,200\r\n2026-01-20,\r\n',
  );
});

test('행이 없으면 결과가 비고 값이 없는 그룹은 0과 빈 칸이다', async (context) => {
  const { root, source, result, log } = setup(context, 'k,금액\na,\n');
  const totals = SUMMARY_TOTALS.slice(1, 3);
  const pipeline = pipelineOf([READ, summarize({ totals }), writing(root, 'summary')]);
  const empty = pipelineOf([summarize({ rows: '[]', totals }), writing(root, 'summary')]);

  await runPipeline(pipeline, source, [root], log);

  assert.equal(readFileSync(result, 'utf8'), '합계,평균\r\n0,\r\n');

  const run = await runPipeline(empty, source, [root], log);

  assert.match(run.error ?? '', /쓸 열이 없습니다/);
});

test('실패 문구에는 칸 내용 없이 행 번호와 열 이름만 넣는다', async (context) => {
  const { root, source, log } = setup(context, '금액\n1\n비밀\n');
  const invalid: [Step, RegExp][] = [
    [summarize({ totals: SUMMARY_TOTALS }), /2번째 행: '금액' 열의 값이 숫자가 아닙니다/],
    [transform({ sortBy: '금액', compare: 'number' }), /2번째 행: '금액' 열/],
    [transform({ sortBy: '없음' }), /1번째 행: '없음' 열이 없습니다/],
    [transform({ distinct: '["없음"]' }), /1번째 행: '없음' 열이 없습니다/],
    [transform({ filter: 'row["금액"]' }), /1번째 행: 거를 조건의 결과가/],
    [transform({ filter: 'number(row["금액"]) > 0' }), /2번째 행: .*숫자로 바꿀 수 없는/],
    [transform({ filter: 'row[row["금액"]] == ""' }), /1번째 행: .*없는 열이나 범위 밖/],
    [transform({ rows: '[1]' }), /1번째 행: 행은 맵이어야/],
  ];

  for (const [step, expected] of invalid) {
    const result = await runPipeline(pipelineOf([READ, step]), source, [root], log);

    assert.match(result.error ?? '', expected);
    assert.doesNotMatch(result.error ?? '', /비밀/);
  }
});

test('잘못된 식과 겹치거나 빈 머리글은 저장 전에 막는다', () => {
  const column = { header: 'a', value: '${row["a"]}' };
  const invalid = [
    transform({ filter: 'row[' }),
    transform({ filter: 'unknown == 1' }),
    transform({ filter: '1' }),
    transform({ rows: '"text"' }),
    transform({ sortBy: '${row}' }),
    transform({ columns: [column, column] }),
    transform({ columns: [{ header: ' ', value: 'a' }] }),
    transform({ columns: [{ header: 'a', value: '${missing}' }] }),
    summarize({ totals: [] }),
    summarize({ totals: [{ method: 'sum', header: 'a' }] }),
    summarize({ totals: [{ method: 'count', header: '' }] }),
    summarize({ totals: [SUMMARY_TOTALS[0], SUMMARY_TOTALS[0]] }),
  ];

  for (const step of invalid) {
    assert.ok(isBlocked(step), JSON.stringify(step));
  }

  assert.ok(!isBlocked(transform({ filter: 'row["a"] == 1', columns: [column] })));
});

test('표를 가공하거나 요약한 실행은 중간부터 재시도할 수 없다', async (context) => {
  const { root, source, log } = setup(context);
  const pipeline = pipelineOf([
    transform({ rows: '[{"a": 1}]' }),
    writing(join(root, 'none'), 'rows'),
  ]);

  await runPipeline(pipeline, source, [root], log);

  await assert.rejects(retryRun(1, pipeline, [root], log), /계산한 표를 되살릴 수 없어/);
});

test('표 가공 식이 사진 변수를 쓰면 파일 내용을 읽는 것으로 본다', () => {
  const steps = [
    transform({ filter: 'row["a"] == takenYear' }),
    transform({ columns: [{ header: 'a', value: '${takenYear}' }] }),
    transform({ filter: 'row["a"] == ""' }),
  ];
  const [, filter, columns, plain] = pipelineOf(steps).nodes;

  assert.equal(nodeReadsContent(filter), true);
  assert.equal(nodeReadsContent(columns), true);
  assert.equal(nodeReadsContent(plain), false);
});
