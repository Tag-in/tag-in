import { wordsUsed } from '../../shared/condition/index.ts';
import { parseExpression, parseTemplate, variableNames } from '../../shared/expression/index.ts';
import { NODE_TYPES, type PipelineNode } from '../../shared/pipeline/index.ts';
import { PHOTO_WORDS, rulesOf } from '../engine/condition/index.ts';

const SOURCES_WITHOUT_CONTENT = ['name', 'file'];

const PHOTO_VARIABLES = ['taken', 'takenYear', 'takenMonth', 'width', 'height'];

const EXPRESSION_INPUTS = ['expression', 'callArguments'];

function textsIn(value: unknown): string[] {
  if (typeof value === 'string') {
    return [value];
  }

  if (typeof value === 'object' && value !== null) {
    return Object.values(value).flatMap(textsIn);
  }

  return [];
}

function namesIn(text: string, isExpression: boolean): string[] {
  try {
    if (isExpression) {
      return variableNames(parseExpression(text));
    }

    return parseTemplate(text).flatMap((part) => {
      return part.kind === 'expression' ? variableNames(part.expression) : [];
    });
  } catch {
    return [];
  }
}

function usesPhotoVariable({ type, options }: PipelineNode): boolean {
  return Object.entries(options).some(([key, value]) => {
    const input = NODE_TYPES[type]?.options[key]?.input ?? '';
    const isExpression = EXPRESSION_INPUTS.includes(input);
    const names = textsIn(value).flatMap((text) => namesIn(text, isExpression));

    return names.some((name) => PHOTO_VARIABLES.includes(name));
  });
}

function rulesReadContent(node: PipelineNode): boolean {
  const words = rulesOf(node).flatMap((rule) => [...wordsUsed(rule)]);

  return words.some((word) => word === 'content' || PHOTO_WORDS.includes(word));
}

function actionReadsContent({ type, options }: PipelineNode): boolean {
  if (type === 'extract') {
    return !SOURCES_WITHOUT_CONTENT.includes(String(options.source));
  }

  if (type === 'duplicate') {
    return options.criterion !== 'nameSize';
  }

  if (type === 'setDate') {
    return options.basis === 'taken';
  }

  return ['readFile', 'readTable', 'pdf', 'fixExtension'].includes(type);
}

export function nodeReadsContent(node: PipelineNode): boolean {
  return actionReadsContent(node) || rulesReadContent(node) || usesPhotoVariable(node);
}
