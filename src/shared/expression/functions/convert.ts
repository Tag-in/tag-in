import { jsonText, toText } from '../format.ts';
import { problem, type FunctionSpec, type Value } from '../types.ts';

const NUMBER_TEXT = /^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/;

export function parseNumber(value: Value): number | undefined {
  if (typeof value === 'number') {
    return value;
  }

  if (typeof value === 'string' && NUMBER_TEXT.test(value.trim())) {
    return Number(value.trim().replaceAll(',', ''));
  }

  return undefined;
}

export const CONVERT_FUNCTIONS: Record<string, FunctionSpec> = {
  number: {
    params: ['any'],
    optional: 0,
    returns: 'number',
    run: (args) => {
      const [value] = args;

      const parsed = parseNumber(value);

      if (parsed === undefined) {
        throw problem('type', '숫자로 바꿀 수 없는 값입니다');
      }

      return parsed;
    },
  },
  text: {
    params: ['any'],
    optional: 0,
    returns: 'text',
    run: (args) => {
      const [value] = args;

      if (Array.isArray(value) || value instanceof Map) {
        return jsonText(value);
      }

      return toText(value);
    },
  },
  bool: {
    params: ['any'],
    optional: 0,
    returns: 'boolean',
    run: (args) => {
      const [value] = args;

      if (typeof value === 'boolean') {
        return value;
      }

      if (value === 'true' || value === 1) {
        return true;
      }

      if (value === 'false' || value === 0) {
        return false;
      }

      throw problem('type', '참/거짓으로 바꿀 수 없는 값입니다');
    },
  },
};
