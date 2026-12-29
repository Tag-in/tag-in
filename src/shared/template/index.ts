export { isTemplate, isVariable, placeholderNames, PLACEHOLDER, usesCounter } from './check.ts';
export { expressionResult, templateIssue, type ExpressionResult } from './issue.ts';
export {
  cleanExtension,
  DEFAULT_KIND_EXTENSIONS,
  KIND_EXTENSION_LIMIT,
  KIND_EXTENSION_PATTERN,
  KIND_NAMES,
  KINDS,
  kindOf,
  type KindExtensions,
  type KindName,
} from './kind.ts';
export type { Variable } from './types.ts';
export { VARIABLE_TYPES } from './types.ts';
