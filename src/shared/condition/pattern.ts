const SPECIAL_CHARACTERS = /[\\^$.+()[\]{}|]/g;

export function regexPattern(value: string): RegExp {
  const source = value.normalize('NFC');

  return new RegExp(source, 'iu');
}

export function wildcardPattern(value: string): RegExp {
  const literal = value.normalize('NFC').replace(SPECIAL_CHARACTERS, '\\$&');
  const [first, ...rest] = literal.replaceAll('?', '.').split(/\*+/);
  const last = rest.pop();

  if (last === undefined) {
    return new RegExp(`^${first}$`, 'ius');
  }

  const middle = rest.map((part, index) => `(?=(.*?${part}))\\${index + 1}`).join('');

  return new RegExp(`^${first}${middle}.*${last}$`, 'ius');
}
