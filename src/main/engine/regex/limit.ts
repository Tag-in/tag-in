import { createContext, Script } from 'node:vm';

export const REGEX_TIME_LIMIT_MS = 1000;

const TIMEOUT_CODE = 'ERR_SCRIPT_EXECUTION_TIMEOUT';

const SCRIPT = new Script('work()');

const context = createContext({ work: undefined as unknown });

export class RegexTimeoutError extends Error {
  constructor() {
    super('정규식 계산이 너무 오래 걸려 중단했습니다. 정규식을 더 단순하게 바꿔 주세요');
  }
}

export function limitRegex<Result>(work: () => Result, timeout = REGEX_TIME_LIMIT_MS): Result {
  context.work = work;

  try {
    return SCRIPT.runInContext(context, { timeout }) as Result;
  } catch (error) {
    if ((error as NodeJS.ErrnoException | undefined)?.code === TIMEOUT_CODE) {
      throw new RegexTimeoutError();
    }

    throw error;
  } finally {
    context.work = undefined;
  }
}
