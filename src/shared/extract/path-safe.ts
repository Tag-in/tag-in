const UNSAFE_CHARACTERS = /[<>:"/\\|?*\p{Cc}]/gu;

export function pathSafeValue(value: string): string {
  return value.replace(UNSAFE_CHARACTERS, '_');
}

export function pathSafeValues(
  extracted: Readonly<Record<string, string>>,
): Record<string, string> {
  const entries = Object.entries(extracted);
  const safeEntries = entries.map(([name, value]) => [name, pathSafeValue(value)]);

  return Object.fromEntries(safeEntries);
}
