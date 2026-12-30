export { typeOfExpression, type VariableTypes } from './analyze.ts';
export { evaluate } from './evaluate.ts';
export { jsonText, toText } from './format.ts';
export { parseNumber } from './functions/convert.ts';
export { FUNCTIONS } from './functions/index.ts';
export {
  COLLECTION_LIMIT,
  EXPRESSION_LENGTH_LIMIT,
  NESTING_LIMIT,
  STEP_LIMIT,
  TEXT_LIMIT,
  VALUE_DEPTH_LIMIT,
} from './limits.ts';
export { parseExpression } from './parse.ts';
export {
  evaluateTemplate,
  parseTemplate,
  renderTemplate,
  templateProblem,
  type TemplatePart,
} from './template.ts';
export { ExpressionError, typeOf, UNPLACED } from './types.ts';
export { checkValue, copyValue, valuesEqual } from './value.ts';
export { usesRegex, variableNames } from './variables.ts';
export type { Environment, ErrorKind, Expression, StaticType, Value, ValueType } from './types.ts';
