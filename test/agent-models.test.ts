import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openConversation } from '../src/main/engine/agent/connect.ts';
import { listModels } from '../src/main/engine/agent/models.ts';
import { providerOfKey } from '../src/shared/agent/index.ts';

const KEYLESS_PROVIDERS = ['openai', 'anthropic', 'gemini', 'openrouter'] as const;

test('키가 없으면 대화를 시작하지 않고 네트워크 요청도 하지 않는다', () => {
  let requests = 0;
  const fetcher: typeof fetch = async () => {
    requests += 1;

    return new Response('{}');
  };

  for (const provider of KEYLESS_PROVIDERS) {
    assert.throws(
      () => openConversation({ provider, model: 'model', key: '' }, { system: '', fetcher }),
      /API 키가 없습니다/,
      provider,
    );
  }

  assert.equal(requests, 0);
});

test('연결의 모델 목록을 불러온다', async () => {
  const fetcher: typeof fetch = async (url, init) => {
    assert.equal(String(url), 'https://api.openai.com/v1/models');
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer key');

    return new Response(JSON.stringify({ data: [{ id: 'gpt-a' }, { id: 'gpt-b' }] }));
  };

  const listed = await listModels({ provider: 'openai', model: '', key: 'key' }, fetcher);

  assert.deepEqual(listed, ['gpt-a', 'gpt-b']);
});

test('API 키 모양으로 어느 회사의 AI인지 알아낸다', () => {
  const cases = [
    ['sk-ant-api03-abc', 'anthropic'],
    ['sk-or-v1-abc', 'openrouter'],
    ['AIzaSyAbc', 'gemini'],
    ['sk-proj-abc', 'openai'],
    ['  sk-abc  ', 'openai'],
    ['gsk_abc', undefined],
    ['', undefined],
  ] as const;

  for (const [key, expected] of cases) {
    assert.equal(providerOfKey(key)?.id, expected, key);
  }
});
