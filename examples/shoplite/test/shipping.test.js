const test = require('node:test');
const assert = require('node:assert/strict');
const { getShippingQuote, SHIPPING_RATES } = require('../src/shipping');

test('quotes US shipping for a single item', () => {
  assert.equal(getShippingQuote('US', 1), SHIPPING_RATES.US.baseFee);
});

test('quotes US shipping for multiple items', () => {
  assert.equal(getShippingQuote('us', 3), 8.49);
});

test('quotes Japan (APAC) shipping', () => {
  assert.equal(getShippingQuote('JP', 2), 5.6);
});

test('normalizes lowercase country codes', () => {
  assert.equal(getShippingQuote('de', 1), SHIPPING_RATES.EU.baseFee);
});

test('rejects unsupported countries', () => {
  assert.throws(() => getShippingQuote('ZZ', 1), /UNSUPPORTED_COUNTRY/);
});
