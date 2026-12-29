import { NODE_TYPES, type Pipeline } from '../../../shared/pipeline/index.ts';

export function nodeNames({ nodes }: Pipeline): Map<string, string> {
  return new Map(
    nodes.map((node) => {
      const { label } = NODE_TYPES[node.type];
      const sameType = nodes.filter((other) => other.type === node.type);
      const order = sameType.indexOf(node) + 1;

      return [node.id, sameType.length > 1 ? `${label} ${order}` : label];
    }),
  );
}

const HANGUL_FIRST = 0xac00;

const HANGUL_LAST = 0xd7a3;

const FINAL_CONSONANTS = 28;

const DIGITS_WITH_FINAL = '013678';

export function withAnd(word: string): string {
  const last = word.at(-1) ?? '';
  const code = last.charCodeAt(0);
  const isHangul = code >= HANGUL_FIRST && code <= HANGUL_LAST;
  const hasFinal = isHangul
    ? (code - HANGUL_FIRST) % FINAL_CONSONANTS !== 0
    : DIGITS_WITH_FINAL.includes(last);

  return `${word}${hasFinal ? '과' : '와'}`;
}
