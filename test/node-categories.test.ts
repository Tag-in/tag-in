import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NODE_CATEGORIES, NODE_TYPES } from '../src/shared/pipeline/index.ts';

test('트리거가 아닌 노드는 정의된 범주 하나에 속한다', () => {
  const categories = Object.keys(NODE_CATEGORIES);

  for (const [type, { trigger, category }] of Object.entries(NODE_TYPES)) {
    if (trigger) {
      assert.equal(category, undefined, type);
    } else {
      assert.ok(category !== undefined && categories.includes(category), type);
    }
  }
});

test('비어 있는 범주가 없다', () => {
  const used = new Set(Object.values(NODE_TYPES).map(({ category }) => category));

  for (const category of Object.keys(NODE_CATEGORIES)) {
    assert.ok(used.has(category as keyof typeof NODE_CATEGORIES), category);
  }
});
