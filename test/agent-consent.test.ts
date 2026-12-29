import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assertConsented,
  CONSENT_REQUIRED_MESSAGE,
  configureSendsRequest,
  createConsentState,
  parseConsent,
  serializeConsent,
} from '../src/main/engine/agent/consent.ts';

test('동의 파일은 agreed가 true일 때만 동의로 읽는다', () => {
  assert.equal(parseConsent('{"agreed":true}'), true);
  assert.equal(parseConsent('{"agreed":false}'), false);
});

test('없거나 깨졌거나 모양이 다른 동의 파일은 동의 없음으로 읽는다', () => {
  const cases = ['', '{깨진 내용', '{}', '{"agreed":"true"}', '[true]', 'true', 'null'];

  for (const text of cases) {
    assert.equal(parseConsent(text), false, text);
  }
});

test('쓴 동의 내용을 다시 읽으면 같은 값이다', () => {
  assert.equal(parseConsent(serializeConsent(true)), true);
  assert.equal(parseConsent(serializeConsent(false)), false);
});

test('동의가 없으면 막고 안내 문구로 거절한다', () => {
  assert.throws(() => assertConsented(false), { message: CONSENT_REQUIRED_MESSAGE });
  assert.doesNotThrow(() => assertConsented(true));
});

test('새 키를 넣을 때만 연결 요청이 나가므로 동의가 필요하다', () => {
  assert.equal(configureSendsRequest({ key: 'sk-abc' }), true);
  assert.equal(configureSendsRequest({ key: null }), false);
  assert.equal(configureSendsRequest({ model: 'gpt' }), false);
  assert.equal(configureSendsRequest({}), false);
  assert.equal(configureSendsRequest({ key: '' }), true);
});

test('동의 전에는 assert가 거절하고 동의 뒤에는 통과한다', async () => {
  const consent = createConsentState(false, async () => undefined);

  assert.throws(() => consent.assert(), { message: CONSENT_REQUIRED_MESSAGE });

  await consent.set(true);

  assert.equal(consent.isAgreed(), true);
  assert.doesNotThrow(() => consent.assert());
});

test('동의와 철회를 동시에 불러도 마지막 호출 값이 파일과 메모리에 남는다', async () => {
  const written: boolean[] = [];

  const consent = createConsentState(false, async (agreed) => {
    const delay = agreed ? 20 : 1;

    await new Promise((resolve) => setTimeout(resolve, delay));

    written.push(agreed);
  });

  const agree = consent.set(true);
  const withdraw = consent.set(false);

  await Promise.all([agree, withdraw]);

  assert.deepEqual(written, [true, false]);
  assert.equal(consent.isAgreed(), false);
});

test('쓰기가 실패하면 값이 그대로이고 다음 쓰기는 이어진다', async () => {
  let shouldFail = true;

  const consent = createConsentState(false, async () => {
    if (shouldFail) {
      throw new Error('쓰기 실패');
    }
  });

  await assert.rejects(consent.set(true), { message: '쓰기 실패' });

  assert.equal(consent.isAgreed(), false);

  shouldFail = false;

  await consent.set(true);

  assert.equal(consent.isAgreed(), true);
});
