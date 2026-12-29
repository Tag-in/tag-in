export const CONTEXT_LIMIT_MESSAGE =
  "대화가 너무 길어졌습니다. '새 대화'를 눌러 새로 시작해 주세요.";

const LIMIT_PATTERNS = [
  /prompt is too long/i,
  /context_length_exceeded/i,
  /maximum context length/i,
];

export function isContextLimitError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);

  return LIMIT_PATTERNS.some((pattern) => pattern.test(message));
}
