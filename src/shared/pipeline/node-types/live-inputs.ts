export const TEMPLATE_INPUTS: readonly string[] = [
  'template',
  'subfolder',
  'outputName',
  'content',
];

export function templatesIn(input: string, value: unknown): string[] {
  if (input === 'extraColumns' && Array.isArray(value)) {
    return value.map((column: { value: string }) => column.value);
  }

  return typeof value === 'string' ? [value] : [];
}

export const LIVE_INPUTS: readonly string[] = [...TEMPLATE_INPUTS, 'expression'];
