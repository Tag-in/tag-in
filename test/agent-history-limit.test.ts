import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isContextLimitError } from '../src/main/engine/agent/context-limit.ts';
import {
  HISTORY_LIMIT,
  pickResultsToShrink,
  SHRUNK_RESULT_NOTICE,
} from '../src/main/engine/agent/history-limit.ts';
import { openAiConversation } from '../src/main/engine/agent/openai.ts';

const BIG = 'x'.repeat(HISTORY_LIMIT / 2);

test('한도 이하면 아무것도 줄이지 않는다', () => {
  const slots = [{ group: 1, length: 100 }];

  assert.deepEqual(pickResultsToShrink(HISTORY_LIMIT, slots), []);
});

test('오래된 결과부터 줄이고 가장 최근 묶음은 남긴다', () => {
  const slots = [
    { group: 1, length: BIG.length },
    { group: 3, length: BIG.length },
    { group: 5, length: BIG.length },
    { group: 5, length: BIG.length },
  ];

  assert.deepEqual(pickResultsToShrink(HISTORY_LIMIT * 2, slots), [0, 1]);
});

test('OpenAI 호환 기록은 줄여도 도구 호출과 결과의 짝이 남는다', async () => {
  const bodies: { messages: { role: string; content: string; tool_call_id?: string }[] }[] = [];
  const fetcher = async (_url: unknown, init?: RequestInit): Promise<Response> => {
    bodies.push(JSON.parse(String(init?.body)));
    const message = { content: 'ok' };

    return new Response(JSON.stringify({ choices: [{ message }] }), { status: 200 });
  };
  const conversation = openAiConversation({
    baseUrl: 'http://x',
    system: 's',
    models: async () => ['m'],
    fetcher,
  });

  conversation.addUser('안녕');

  for (const id of ['a', 'b', 'c']) {
    conversation.addResults([{ id, content: BIG, isError: false }]);
    await conversation.step([]);
  }

  const sent = bodies[2].messages.filter((message) => message.role === 'tool');

  assert.deepEqual(
    sent.map((message) => message.tool_call_id),
    ['a', 'b', 'c'],
  );
  assert.equal(sent[0].content, SHRUNK_RESULT_NOTICE);
  assert.equal(sent[2].content, BIG);
});

test('입력 한도 오류만 한도 오류로 가른다', () => {
  assert.equal(isContextLimitError(new Error('400 prompt is too long: 250000 tokens')), true);
  assert.equal(isContextLimitError(new Error('AI 응답 오류 (400): context_length_exceeded')), true);
  assert.equal(isContextLimitError(new Error("This model's maximum context length is 8192")), true);
  assert.equal(isContextLimitError(new Error('AI 응답 오류 (401): 키가 올바르지 않습니다')), false);
  assert.equal(isContextLimitError('network down'), false);
});
