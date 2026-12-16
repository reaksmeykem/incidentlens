const test = require('node:test');
const assert = require('node:assert/strict');
const { checkout, computeDiscount } = require('../src/cart');

const cart = {
  currency: 'USD',
  items: [
    { sku: 'KB-01', price: 49.99, qty: 1 },
    { sku: 'CABLE-2', price: 9.5, qty: 2 },
  ],
};

test('checks out a US order with shipping and tax', () => {
  const order = checkout(cart, { country: 'US', zip: '94107' });
  assert.equal(order.subtotal, 68.99);
  assert.equal(order.shipping, 8.49);
  assert.equal(order.tax, 5.52);
  assert.equal(order.total, 83);
});

test('checks out a Japan order', () => {
  const order = checkout(cart, { country: 'JP', city: 'Tokyo' });
  assert.equal(order.shipping, 6.7);
  assert.equal(order.total, 75.69);
});

test('applies a percentage coupon before tax', () => {
  const order = checkout({ ...cart, coupon: { code: 'SAVE10', percentOff: 10 } }, { country: 'US' });
  assert.equal(order.discount, 6.9);
  assert.equal(order.tax, 4.97);
  assert.equal(order.total, 75.55);
});

test('rejects malformed coupons', () => {
  assert.throws(() => computeDiscount(50, { code: 'BAD', percentOff: 150 }), /INVALID_COUPON/);
});

test('rejects empty carts', () => {
  assert.throws(() => checkout({ items: [] }, { country: 'US' }), /CART_EMPTY/);
});
