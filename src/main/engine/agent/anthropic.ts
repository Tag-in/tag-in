import Anthropic from '@anthropic-ai/sdk';
import { pickResultsToShrink, SHRUNK_RESULT_NOTICE, type ResultSlot } from './history-limit.ts';
import type { Conversation, ModelStep, ToolCall, ToolResult, ToolSpec } from './types.ts';

export interface AnthropicOptions {
  key: string;
  model: string;
  system: string;
}

const MAX_TOKENS = 16_000;

const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

const FALLBACK_MODELS = new Set([
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-sonnet-5-5',
  'claude-fable-5-2',
  'claude-fable-5-1',
]);

export async function listAnthropicModels(key: string): Promise<string[]> {
  const client = new Anthropic({ apiKey: key });
  const ids: string[] = [];

  for await (const model of client.models.list()) {
    ids.push(model.id);
  }

  return ids;
}

export function anthropicConversation(options: AnthropicOptions): Conversation {
  const client = new Anthropic({ apiKey: options.key });
  const messages: Anthropic.Beta.BetaMessageParam[] = [];
  const hasFallback = FALLBACK_MODELS.has(options.model);

  function shrinkOldResults(): void {
    const slots: ResultSlot[] = [];
    const blocks: Anthropic.Beta.BetaToolResultBlockParam[] = [];

    for (const [group, message] of messages.entries()) {
      if (message.role !== 'user' || typeof message.content === 'string') {
        continue;
      }

      for (const block of message.content) {
        if (block.type === 'tool_result') {
          blocks.push(block);
          slots.push({ group, length: JSON.stringify(block.content ?? '').length });
        }
      }
    }

    const total = JSON.stringify(messages).length;

    for (const index of pickResultsToShrink(total, slots)) {
      blocks[index].content = SHRUNK_RESULT_NOTICE;
    }
  }

  async function create(
    tools: readonly ToolSpec[],
    signal?: AbortSignal,
  ): Promise<Anthropic.Beta.BetaMessage> {
    const wireTools = tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      input_schema: tool.schema as Anthropic.Beta.BetaTool.InputSchema,
    }));
    shrinkOldResults();

    const request = {
      model: options.model,
      max_tokens: MAX_TOKENS,
      cache_control: { type: 'ephemeral' as const },
      system: options.system,
      tools: wireTools,
      messages,
    };

    if (!hasFallback) {
      return client.beta.messages.create(request, { signal });
    }

    return client.beta.messages.create(
      { ...request, betas: [FALLBACK_BETA], fallbacks: 'default' },
      { signal },
    );
  }

  return {
    addUser(text) {
      messages.push({ role: 'user', content: text });
    },

    async step(tools, signal): Promise<ModelStep> {
      const response = await create(tools, signal);

      messages.push({ role: 'assistant', content: response.content });

      if (response.stop_reason === 'refusal') {
        return { text: 'AI가 이 요청을 처리하지 않았습니다. 다르게 요청해 주세요.', calls: [] };
      }

      const texts: string[] = [];
      const calls: ToolCall[] = [];

      for (const block of response.content) {
        if (block.type === 'text') {
          texts.push(block.text);
        }

        if (block.type === 'tool_use') {
          calls.push({ id: block.id, name: block.name, input: block.input });
        }
      }

      return { text: texts.join('\n'), calls };
    },

    addResults(results: readonly ToolResult[]) {
      const content = results.map((result) => ({
        type: 'tool_result' as const,
        tool_use_id: result.id,
        content: result.content,
        is_error: result.isError,
      }));

      messages.push({ role: 'user', content });
    },
  };
}
