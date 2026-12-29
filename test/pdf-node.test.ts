import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { nodeReadsContent } from '../src/main/app/content-reads.ts';
import { parsePipeline } from '../src/main/engine/pipeline/index.ts';
import { previewPipeline } from '../src/main/engine/preview/index.ts';
import { openRunLog } from '../src/main/engine/run-log/index.ts';
import { runPipeline } from '../src/main/engine/runner/index.ts';
import { runChecks } from '../src/shared/pipeline/index.ts';
import { renameVariable } from '../src/renderer/features/editor/draft.ts';

const VARIABLES = {
  text: { type: 'text', initial: '' },
  count: { type: 'number', initial: 0 },
};

function pipelineOf(options: Record<string, unknown>) {
  const position = { x: 0, y: 0 };
  const nodes = [
    { id: 'manual', type: 'manual', options: {}, position },
    { id: 'pdf', type: 'pdf', options, position },
    { id: 'log', type: 'log', options: { message: '${count}:${trim(text)}' }, position },
  ];
  const edges = [
    { from: 'manual', fromPort: 'out', to: 'pdf' },
    { from: 'pdf', fromPort: 'out', to: 'log' },
  ];
  const pipeline = { schemaVersion: 1, id: 'pipeline', name: '시험', nodes, edges };

  return parsePipeline({ ...pipeline, variables: VARIABLES });
}

function pdfOf(pages: readonly string[]): Buffer {
  const kids = pages.map((_, index) => `${4 + index * 2} 0 R`).join(' ');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];

  pages.forEach((word, index) => {
    const stream = `BT /F1 12 Tf 72 720 Td (${word}) Tj ET`;
    const resources = '<< /Font << /F1 3 0 R >> >>';

    objects.push(
      `<< /Type /Page /Parent 2 0 R /Resources ${resources} /Contents ${5 + index * 2} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  });

  const body = objects.map((object, index) => `${index + 1} 0 obj\n${object}\nendobj\n`).join('');

  return Buffer.from(`%PDF-1.4\n${body}trailer\n<< /Root 1 0 R >>\n%%EOF`);
}

async function runOn(context: TestContext, content: Buffer, options: Record<string, unknown>) {
  const root = mkdtempSync(join(tmpdir(), 'tag-in-pdf-'));
  const source = join(root, 'sample.pdf');
  const log = openRunLog(join(root, 'log.db'));
  const pipeline = pipelineOf({ into: 'text', pageCountInto: 'count', ...options });

  writeFileSync(source, content);
  context.after(() => {
    log.close();
    rmSync(root, { recursive: true, force: true });
  });

  const [preview] = await previewPipeline(pipeline, [source], [root]);
  const result = await runPipeline(pipeline, source, [root], log);
  const message = log.stepsOf(1).at(-1)?.message;

  return { preview, result, message };
}

test('쪽 범위의 글자와 전체 쪽수를 담는다', async (context) => {
  const content = pdfOf(['one', 'two', 'three']);
  const { preview, result, message } = await runOn(context, content, { pages: '2-9' });

  assert.equal(preview.error, undefined);
  assert.equal(result.status, 'succeeded', result.error);
  assert.match(message ?? '', /^3:two\s+three$/);
});

test('범위가 없으면 전체를 읽는다', async (context) => {
  const { message } = await runOn(context, pdfOf(['one', 'two']), {});

  assert.match(message ?? '', /^2:one\s+two$/);
});

const plainPdf = pdfOf(['one']).toString();
const encryption = `/Encrypt << /Filter /Standard /V 1 /R 2 /P -4 /O <${'0'.repeat(64)}> /U <${'0'.repeat(64)}> >>`;
const encryptedPdf = plainPdf.replace('/Root 1 0 R', `/Root 1 0 R /ID [<00> <00>] ${encryption}`);

for (const [title, content, options] of [
  ['깨진 PDF', Buffer.from('%PDF-broken'), {}],
  ['암호 PDF', Buffer.from(encryptedPdf), {}],
  ['없는 쪽', pdfOf(['one']), { pages: '2' }],
  ['범위 없는 51쪽', pdfOf(Array.from({ length: 51 }, () => 'x')), {}],
] as const) {
  test(`${title}는 오류다`, async (context) => {
    const { preview, result } = await runOn(context, content, options);

    assert.notEqual(preview.error, undefined);
    assert.equal(result.status, 'failed');
  });
}

test('쪽 범위 형식과 변수 타입이 틀리면 차단한다', () => {
  for (const pages of ['0', '3-1', '1-51', 'a', '1,2']) {
    assert.throws(() => pipelineOf({ pages, into: 'text' }));
  }

  const pipeline = pipelineOf({ into: 'count', pageCountInto: 'text' });
  const findings = runChecks(pipeline, { programIds: new Set() });
  const blocked = findings.filter((finding) => finding.nodeId === 'pdf');

  assert.equal(blocked.length, 2);
});

test('쪽수만 써도 파일 내용을 읽는 것으로 보고, 변수 이름 바꾸기를 따라간다', () => {
  const pipeline = pipelineOf({ into: 'text', pageCountInto: 'count' });
  const renamed = renameVariable(pipeline, 'count', 'total');

  assert.equal(nodeReadsContent(pipeline.nodes[1]), true);
  assert.equal(renamed.nodes[1].options.pageCountInto, 'total');
});
