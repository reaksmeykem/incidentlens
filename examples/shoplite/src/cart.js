const { getShippingQuote } = require('./shipping');
const { roundMoney } = require('./money');

const TAX_RATES = {
  US: 0.08,
  CA: 0.05,
};

function computeDiscount(subtotal, coupon) {
  if (!coupon) return 0;
  const percent = Number(coupon.percentOff);
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) {
    throw new Error(`INVALID_COUPON: ${coupon.code || 'unknown'}`);
  }
  return roundMoney(subtotal * (percent / 100));
}

function checkout(cart, address) {
  if (!cart || !Array.isArray(cart.items) || cart.items.length === 0) {
    throw new Error('CART_EMPTY');
  }
  const itemCount = cart.items.reduce((count, item) => count + item.qty, 0);
  const subtotal = cart.items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const discount = computeDiscount(subtotal, cart.coupon);
  const shipping = getShippingQuote(address.country, itemCount);
  const taxable = Math.max(0, subtotal - discount);
  const tax = roundMoney(taxable * (TAX_RATES[address.country] || 0));
  const total = roundMoney(taxable + shipping + tax);

  return {
    subtotal: roundMoney(subtotal),
    discount,
    shipping,
    tax,
    total,
    currency: cart.currency || 'USD',
  };
}

module.exports = { TAX_RATES, computeDiscount, checkout };
