import { z } from 'zod';
import type { AgentSettingsChange } from '../../../shared/agent/index.ts';

const STORED_CONSENT = z.object({
  agreed: z.boolean(),
});

export const CONSENT_REQUIRED_MESSAGE = 'AI로 보내는 정보 안내에 동의한 뒤에 쓸 수 있습니다';

export function parseConsent(text: string): boolean {
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch {
    return false;
  }

  const parsed = STORED_CONSENT.safeParse(value);

  if (!parsed.success) {
    return false;
  }

  return parsed.data.agreed;
}

export function serializeConsent(agreed: boolean): string {
  return `${JSON.stringify({ agreed })}\n`;
}

export function configureSendsRequest(change: AgentSettingsChange): boolean {
  return typeof change.key === 'string';
}

export function assertConsented(consented: boolean): void {
  if (!consented) {
    throw new Error(CONSENT_REQUIRED_MESSAGE);
  }
}

export interface ConsentState {
  isAgreed(): boolean;
  assert(): void;
  set(agreed: boolean): Promise<void>;
}

export function createConsentState(
  initial: boolean,
  write: (agreed: boolean) => Promise<void>,
): ConsentState {
  let agreed = initial;
  let queue: Promise<void> = Promise.resolve();

  async function apply(next: boolean): Promise<void> {
    await write(next);

    agreed = next;
  }

  return {
    isAgreed: () => agreed,
    assert: () => assertConsented(agreed),
    set(next) {
      const result = queue.then(() => apply(next));

      queue = result.catch(() => undefined);

      return result;
    },
  };
}
