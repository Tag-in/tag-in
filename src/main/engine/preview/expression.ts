import { basename, dirname } from 'node:path';
import {
  ExpressionError,
  jsonText,
  parseExpression,
  parseTemplate,
  usesRegex,
  variableNames,
  type Expression,
  type Value,
} from '../../../shared/expression/index.ts';
import type { ExpressionPreview } from '../../../shared/ipc/index.ts';
import {
  declaredNames,
  LIVE_INPUTS,
  loopBindings,
  NODE_TYPES,
  parametersOf,
} from '../../../shared/pipeline/index.ts';
import {
  cleanName,
  planRecord,
  planRename,
  planTransfer,
  planWriteFile,
} from '../actions/index.ts';
import { assertAllowed } from '../path-check/index.ts';
import { parsePipeline, type Pipeline, type PipelineNode } from '../pipeline/index.ts';
import { readTarget } from '../runner/index.ts';
import { waitSeconds } from '../condition/index.ts';
import { assertStride, loopCondition, loopList, rangeNumber } from '../loops/index.ts';
import { explainFailure } from '../safe-fs/index.ts';
import { evaluateForFile, fileValues, render, TemplateError } from '../template/index.ts';
import { assignedValue, cutValueText, withScope, type VariableStore } from '../variables/index.ts';
import { firstSource } from './sources.ts';

const INPUT_NAME = '입력칸';

const UNKNOWN_UNTIL_RUN = '실행해야 알 수 있습니다';

const CHECK_IN_PREVIEW = '정규식을 쓰는 식은 미리보기에서 확인하세요';

const NO_FILE = '감시 폴더에 미리 계산해 볼 파일이 없습니다';

const OTHER_PROBLEM = '파이프라인의 다른 문제를 먼저 고치면 계산합니다';

const TOO_SLOW = '계산이 오래 걸립니다. 미리보기에서 확인하세요';

const EMPTY_SUBFOLDER = '하위 폴더 이름이 비어 있어 대상 폴더에 바로 들어갑니다';

const TIME_LIMIT_MILLISECONDS = 200;

class TimeLimitError extends Error {}

function timeLimit(): () => void {
  let deadline: number | undefined;

  return () => {
    deadline ??= performance.now() + TIME_LIMIT_MILLISECONDS;

    if (performance.now() > deadline) {
      throw new TimeLimitError();
    }
  };
}

const NEUTRAL_EXPRESSIONS = ['1', 'true', '""', '[]', '{}'];

interface DraftNode {
  id?: unknown;
  options?: object;
}

function withOption(draft: unknown, nodeId: string, key: string, value: string): unknown {
  const { nodes } = draft as { nodes?: DraftNode[] };
  const replaced = nodes?.map((node) => {
    if (node?.id !== nodeId) {
      return node;
    }

    return { ...node, options: { ...node.options, [key]: value } };
  });

  return { ...(draft as object), nodes: replaced };
}

function parses(draft: unknown): boolean {
  try {
    parsePipeline(draft);

    return true;
  } catch {
    return false;
  }
}

function isOwnProblem(draft: unknown, nodeId: string, key: string): boolean {
  const { nodes } = draft as { nodes?: (DraftNode & { type?: string })[] };
  const type = nodes?.find((node) => node?.id === nodeId)?.type;
  const input = NODE_TYPES[String(type)]?.options[key]?.input;
  const neutrals = input === 'expression' ? NEUTRAL_EXPRESSIONS : ['a'];

  return neutrals.some((neutral) => parses(withOption(draft, nodeId, key, neutral)));
}

function sourceOf(pipeline: Pipeline, nodeId: string, key: string) {
  const node = pipeline.nodes.find((candidate) => candidate.id === nodeId);
  const input = node && NODE_TYPES[node.type].options[key]?.input;
  const source = node?.options[key];
  const isLive = input !== undefined && LIVE_INPUTS.includes(input);

  if (node === undefined || !isLive || typeof source !== 'string') {
    throw new Error('미리 계산할 수 없는 입력칸입니다');
  }

  return { node, input, source };
}

function expressionsIn(source: string, input: string): Expression[] {
  try {
    if (input === 'expression') {
      return [parseExpression(source)];
    }

    const parts = parseTemplate(source);

    return parts.flatMap((part) => (part.kind === 'expression' ? [part.expression] : []));
  } catch (error) {
    if (error instanceof ExpressionError) {
      throw new TemplateError(INPUT_NAME, error);
    }

    throw error;
  }
}

function runtimeNames(pipeline: Pipeline): Set<string> {
  const written = pipeline.nodes.flatMap((node) => {
    const targets = [node.options.into, node.options.pageCountInto];

    if (node.type === 'set') {
      targets.push(node.options.name);
    }

    const loopNames = loopBindings(node).map(([name]) => name);

    return [...targets.map(String), ...loopNames];
  });
  const extracted = declaredNames(pipeline.nodes);
  const parameters = Object.keys(parametersOf(pipeline));

  return new Set(['counter', 'error', 'errorNode', ...written, ...extracted, ...parameters]);
}

async function renderPlain(source: string, file: string): Promise<string> {
  const values = await fileValues(file);

  return render(source, { ...values, counter: '' }, INPUT_NAME);
}

async function renderName(
  node: PipelineNode,
  key: string,
  source: string,
  file: string,
): Promise<string> {
  const field = `${node.type}.${key}`;

  if (field === 'writeFile.name' || field === 'writeTable.name') {
    const options = { folder: '', name: source, content: '' };
    const { target } = await planWriteFile(file, options);

    return basename(target);
  }

  if (field === 'appendRecord.name') {
    const target = await planRecord(file, { folder: '', name: source, columns: [] });

    return basename(target);
  }

  if (field === 'readFile.name' || field === 'readTable.name') {
    const options = { ...node.options, folder: '' };
    const target = await readTarget({ ...node, options }, file);

    return basename(target);
  }

  const text = await renderPlain(source, file);

  if (field === 'command.name') {
    return cleanName(text, `.${node.options.extension ?? ''}`);
  }

  return text;
}

function shown(value: Value): string {
  return typeof value === 'string' ? value : jsonText(value);
}

async function computeExpression(
  pipeline: Pipeline,
  node: PipelineNode,
  key: string,
  source: string,
  file: string,
  variables: Record<string, Value>,
): Promise<string> {
  const field = `${node.type}.${key}`;

  if (field === 'wait.seconds') {
    return shown(await waitSeconds(node, file));
  }

  if (field === 'while.condition') {
    return shown(await loopCondition(node, file));
  }

  if (field === 'forEach.list') {
    return shown(await loopList(node, file));
  }

  if (field === 'forEach.from' || field === 'forEach.to') {
    return shown(await rangeNumber(node, key as 'from' | 'to', file));
  }

  if (field === 'forEach.step') {
    const stride = await rangeNumber(node, 'step', file);

    assertStride(0, stride);

    return shown(stride);
  }

  const value = await evaluateForFile(source, file, INPUT_NAME);

  if (field === 'set.value') {
    const name = String(node.options.name);
    const declaration = pipeline.variables?.[name];

    if (declaration === undefined) {
      throw new Error(`선언하지 않은 변수입니다: ${name}`);
    }

    assignedValue(node, declaration, variables[name], value);
  }

  return shown(value);
}

async function compute(
  pipeline: Pipeline,
  node: PipelineNode,
  key: string,
  input: string,
  source: string,
  file: string,
  variables: Record<string, Value>,
): Promise<string> {
  if (input === 'expression') {
    return computeExpression(pipeline, node, key, source, file, variables);
  }

  if (input === 'template') {
    const candidate = await planRename(file, source);

    return basename(candidate(0));
  }

  if (input === 'subfolder') {
    const target = await planTransfer(file, { folder: '', subfolder: source });

    const folder = dirname(target);

    return folder === '.' ? EMPTY_SUBFOLDER : folder;
  }

  return renderName(node, key, source, file);
}

export async function previewExpression(
  draft: unknown,
  nodeId: string,
  key: string,
  allowedDirs: readonly string[],
  store: VariableStore,
): Promise<ExpressionPreview | undefined> {
  let fileName: string | undefined;

  try {
    const pipeline = parsePipeline(draft);
    const { node, input, source } = sourceOf(pipeline, nodeId, key);

    if (input !== 'expression' && !source.includes('${')) {
      return undefined;
    }

    const expressions = expressionsIn(source, input);
    const unknown = runtimeNames(pipeline);
    const names = expressions.flatMap(variableNames);

    if (node.type === 'transformTable' && key === 'filter') {
      unknown.add('row');
    }

    if (names.some((name) => unknown.has(name))) {
      return { text: UNKNOWN_UNTIL_RUN };
    }

    if (expressions.some(usesRegex)) {
      return { text: CHECK_IN_PREVIEW };
    }

    const file = await firstSource(pipeline, allowedDirs);

    if (file === undefined) {
      return { text: NO_FILE };
    }

    await assertAllowed(file, allowedDirs);
    fileName = basename(file);

    const { values } = await store.load(pipeline);
    const scope = { variables: values, onStep: timeLimit() };
    const text = await withScope(scope, () => {
      return compute(pipeline, node, key, input, source, file, values);
    });

    return { text: cutValueText(text), file: fileName };
  } catch (error) {
    if (error instanceof TimeLimitError) {
      return { text: TOO_SLOW, file: fileName };
    }

    if (!parses(draft) && !isOwnProblem(draft, nodeId, key)) {
      return { text: OTHER_PROBLEM };
    }

    const message = explainFailure(error as Error);

    return { text: cutValueText(message), file: fileName, isError: true };
  }
}
