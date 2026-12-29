import { z } from 'zod';
import { PROVIDER_IDS } from '../../../shared/agent/index.ts';

const STORED_AGENT = z.object({
  provider: z.enum(PROVIDER_IDS),
  model: z.string().trim().max(200),
  key: z.string().min(1),
});

export type StoredAgent = z.infer<typeof STORED_AGENT>;

export function parseStoredAgent(text: string): StoredAgent | undefined {
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }

  const parsed = STORED_AGENT.safeParse(value);

  if (!parsed.success) {
    return undefined;
  }

  return parsed.data;
}
