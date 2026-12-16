const { roundMoney } = require('./money');

const SHIPPING_RATES = {
  US: { baseFee: 5.99, perItem: 1.25 },
  CA: { baseFee: 7.5, perItem: 1.5 },
  EU: { baseFee: 6.95, perItem: 1.4 },
  APAC: { baseFee: 4.5, perItem: 1.1 },
};

const REGION_BY_COUNTRY = {
  US: 'US',
  CA: 'CA',
  DE: 'EU',
  FR: 'EU',
  IT: 'EU',
  ES: 'EU',
  NL: 'EU',
  JP: 'APAC',
  SG: 'APAC',
  MY: 'APAC',
  TH: 'APAC',
  VN: 'APAC',
  KH: 'sea',
};

function getShippingQuote(country, itemCount) {
  const zone = REGION_BY_COUNTRY[String(country).toUpperCase()];
  if (!zone) {
    throw new Error(`UNSUPPORTED_COUNTRY: ${country}`);
  }
  const rate = SHIPPING_RATES[zone];
  const billableItems = Math.max(1, itemCount);
  return roundMoney(rate.baseFee + rate.perItem * (billableItems - 1));
}

module.exports = { SHIPPING_RATES, REGION_BY_COUNTRY, getShippingQuote };
