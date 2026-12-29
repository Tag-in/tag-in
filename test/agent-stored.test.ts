import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseStoredAgent } from '../src/main/engine/agent/stored.ts';

test('키가 있는 저장 내용은 그대로 읽는다', () => {
  const text = JSON.stringify({ provider: 'anthropic', model: 'claude-opus-5-5', key: 'abc' });

  assert.deepEqual(parseStoredAgent(text), {
    provider: 'anthropic',
    model: 'claude-opus-5-5',
    key: 'abc',
  });
});

test('옛 기본 무료 AI 저장 내용은 키 없음으로 읽는다', () => {
  const text = JSON.stringify({ provider: 'tagin-free', model: '' });

  assert.equal(parseStoredAgent(text), undefined);
});

test('키가 없거나 모르는 제공사이거나 깨진 내용은 키 없음으로 읽는다', () => {
  const cases = [
    JSON.stringify({ provider: 'openai', model: '' }),
    JSON.stringify({ provider: 'unknown', model: '', key: 'abc' }),
    '{}',
    '{깨진 내용',
    '',
  ];

  for (const text of cases) {
    assert.equal(parseStoredAgent(text), undefined, text);
  }
});
