const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseId, parseDecimal, parseDate } = require('../utils/validation');

test('IDs reject coercible non-scalar values and unsafe integers', () => {
  for (const value of [true, false, [1], {}, Number.MAX_SAFE_INTEGER + 1, '9007199254740993']) {
    assert.throws(() => parseId(value), e => e.statusCode === 400);
  }
  assert.equal(parseId('42'), 42);
});

test('decimals reject non-numeric types while preserving numeric strings and zero', () => {
  for (const value of [true, false, [], [2], {}, ' ', Infinity]) {
    assert.throws(() => parseDecimal(value, 'Amount'), e => e.statusCode === 400);
  }
  assert.equal(parseDecimal('12.34', 'Amount'), 12.34);
  assert.equal(parseDecimal(0, 'Amount'), 0);
});

test('calendar dates reject rollover and accept leap days', () => {
  assert.throws(() => parseDate('2026-02-29'), e => e.statusCode === 400);
  assert.equal(parseDate('2024-02-29'), '2024-02-29');
});
