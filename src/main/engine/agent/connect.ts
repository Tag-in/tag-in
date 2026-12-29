import { providerOf } from '../../../shared/agent/index.ts';
import { anthropicConversation } from './anthropic.ts';
import { openAiConversation } from './openai.ts';
import type { Connection, Conversation, Fetcher } from './types.ts';

export const NO_KEY_MESSAGE = 'API 키가 없습니다. 설정의 "AI" 탭에서 키를 넣어 주세요.';

export interface ConnectOptions {
  system: string;
  fetcher?: Fetcher;
}

export function openConversation(connection: Connection, options: ConnectOptions): Conversation {
  const provider = providerOf(connection.provider);
  const { system, fetcher } = options;

  if (connection.key === '') {
    throw new Error(NO_KEY_MESSAGE);
  }

  if (connection.provider === 'anthropic') {
    return anthropicConversation({ key: connection.key, model: connection.model, system });
  }

  return openAiConversation({
    baseUrl: provider.baseUrl,
    key: connection.key,
    system,
    models: async () => [connection.model],
    fetcher,
  });
}
