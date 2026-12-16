# IncidentLens Report — Checkout 500s for Cambodia (KH) orders: shipping rate lookup returns undefined

Generated 2026-12-16T06:46:13.802Z · Repository `shoplite` · Total runtime 12.4s · Nexus calls 4 · Cost $0.01795

**Severity:** high · **Root-cause confidence:** 99%

## Incident summary

All checkout requests with country KH fail with a TypeError reading 'baseFee' inside getShippingQuote, returning HTTP 500 to the customer. The cluster C2 recorded 5 failures between 2026-12-15T09:15:03.447Z and 2026-12-15T09:20:12.709Z, all with country=KH and status=500. The single C1 event is a handled 400 rejection for an unsupported country (ZZ) and is not the incident.

- **Affected flow:** POST /api/checkout -> checkout() in src/cart.js -> getShippingQuote() in src/shipping.js
- **Impact:** Every checkout from Cambodia (KH) fails with a 500 error, so those customers cannot complete an order.
- **Signals:**
  - 5 occurrences of TypeError: Cannot read properties of undefined (reading 'baseFee') at getShippingQuote (/app/src/shipping.js:33:26)
  - All 5 failures have observedFields country=KH and status=500
  - Stack trace shows the path checkout (/app/src/cart.js:26:29) -> getShippingQuote (/app/src/shipping.js:33:26)
  - src/shipping.js REGION_BY_COUNTRY contains KH: 'sea' while SHIPPING_RATES has no 'sea' entry
  - Failures span 2026-12-15T09:15:03.447Z to 2026-12-15T09:20:12.709Z with items counts of 1 and 2, so the failure is independent of item count

## Root cause

In src/shipping.js, REGION_BY_COUNTRY maps Cambodia (KH) to the zone 'sea' (line 23), but SHIPPING_RATES defines only US, CA, EU, and APAC. getShippingQuote() therefore resolves zone='sea', looks up SHIPPING_RATES['sea'] which is undefined, and then dereferences rate.baseFee at line 33, throwing the observed TypeError. The mapping is inconsistent with the rest of Southeast Asia, which is already mapped to APAC (SG, MY, TH, VN).

**Failure chain:** A checkout with country KH calls getShippingQuote('KH', itemCount), which maps KH to 'sea'. SHIPPING_RATES['sea'] is undefined, so evaluating rate.baseFee throws TypeError: Cannot read properties of undefined (reading 'baseFee'), which the server catches and returns as HTTP 500.

### Evidence

1. VERIFIED `src/shipping.js:23` — This is the faulty mapping: KH is assigned to a zone named 'sea'.

   ```
   KH: 'sea',
   ```

2. VERIFIED `src/shipping.js:31` — For KH, zone is 'sea', and SHIPPING_RATES has no 'sea' entry, so rate becomes undefined.

   ```
   const rate = SHIPPING_RATES[zone];
   ```

3. VERIFIED `src/shipping.js:33` — This is the exact crash site from the stack trace: reading baseFee from the undefined rate throws the TypeError.

   ```
   return roundMoney(rate.baseFee + rate.perItem * (billableItems - 1));
   ```

4. VERIFIED `src/shipping.js:7` — The APAC rate exists and is already used for neighboring Southeast Asian countries, making APAC the correct existing zone for KH.

   ```
   APAC: { baseFee: 4.5, perItem: 1.1 },
   ```

## Fix strategy

Change the KH entry in REGION_BY_COUNTRY from 'sea' to 'APAC' so KH resolves to the existing APAC shipping rate. This is the minimal source fix and aligns KH with the other Southeast Asian countries.

## Regression test (fails before fix, passes after)

On the buggy code, REGION_BY_COUNTRY maps KH to the nonexistent zone 'sea', so getShippingQuote('KH', 1) dereferences SHIPPING_RATES['sea'].baseFee and throws the same TypeError that causes the checkout 500s. The test asserts the fixed behavior: KH resolves to the existing APAC rate (baseFee 4.5, perItem 1.1), so 1 item costs 4.5, 2 items cost 5.6, and the 3-item cart ships for 6.7. It also verifies unsupported countries still throw UNSUPPORTED_COUNTRY, ensuring the fix does not weaken validation.

- File: `test/incident-regression.test.js` · attempts: 1
- Result on buggy code: FAILED as expected (exit 1)

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { getShippingQuote, SHIPPING_RATES } = require('../src/shipping');
const { checkout } = require('../src/cart');

test('KH shipping resolves to the APAC rate and checkout succeeds', () => {
  assert.equal(getShippingQuote('KH', 1), SHIPPING_RATES.APAC.baseFee);
  assert.equal(getShippingQuote('KH', 2), 5.6);

  const cart = {
    currency: 'USD',
    items: [
      { sku: 'KB-01', price: 49.99, qty: 1 },
      { sku: 'CABLE-2', price: 9.5, qty: 2 },
    ],
  };
  const order = checkout(cart, { country: 'KH', city: 'Phnom Penh' });
  assert.equal(order.shipping, 6.7);
});

test('unsupported countries are still rejected', () => {
  assert.throws(() => getShippingQuote('ZZ', 1), /UNSUPPORTED_COUNTRY/);
});
```

## Patch

Change the KH entry in REGION_BY_COUNTRY from the nonexistent 'sea' zone to 'APAC', so Cambodian orders resolve to the existing APAC shipping rate instead of crashing on an undefined rate.

- **`src/shipping.js`** — KH was mapped to 'sea', a zone with no entry in SHIPPING_RATES, causing rate to be undefined and the TypeError at rate.baseFee. Mapping KH to 'APAC' (the zone already used for SG, MY, TH, VN) makes the lookup succeed and aligns Cambodia with the rest of Southeast Asia.

```diff
--- a/src/shipping.js
+++ b/src/shipping.js
@@ -20,7 +20,7 @@
   MY: 'APAC',
   TH: 'APAC',
   VN: 'APAC',
-  KH: 'sea',
+  KH: 'APAC',
 };
 
 function getShippingQuote(country, itemCount) {
--- /dev/null
+++ b/test/incident-regression.test.js
@@ -0,0 +1,23 @@
+const test = require('node:test');
+const assert = require('node:assert/strict');
+const { getShippingQuote, SHIPPING_RATES } = require('../src/shipping');
+const { checkout } = require('../src/cart');
+
+test('KH shipping resolves to the APAC rate and checkout succeeds', () => {
+  assert.equal(getShippingQuote('KH', 1), SHIPPING_RATES.APAC.baseFee);
+  assert.equal(getShippingQuote('KH', 2), 5.6);
+
+  const cart = {
+    currency: 'USD',
+    items: [
+      { sku: 'KB-01', price: 49.99, qty: 1 },
+      { sku: 'CABLE-2', price: 9.5, qty: 2 },
+    ],
+  };
+  const order = checkout(cart, { country: 'KH', city: 'Phnom Penh' });
+  assert.equal(order.shipping, 6.7);
+});
+
+test('unsupported countries are still rejected', () => {
+  assert.throws(() => getShippingQuote('ZZ', 1), /UNSUPPORTED_COUNTRY/);
+});
```

## Verification

| Check | Result | Passed | Failed |
| --- | --- | --- | --- |
| Baseline suite (before changes) | pass | 10 | 0 |
| Regression test on buggy code | fail (reproduced) | 1 | 1 |
| Regression test after patch | pass | 2 | 0 |
| Full suite after patch | pass | 12 | 0 |

## Nexus routing ledger

| # | Step | Requested | Routed model | Latency | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | incident triage | auto | deepseek-v4p1-flash-1214-ultrafast | 1.60s | 3522 | $0.00165 |
| 2 | root cause analysis | auto | deepseek-v4p1-flash-1214-ultrafast | 3.98s | 7184 | $0.00650 |
| 3 | regression test generation | auto | deepseek-v4p1-flash-1214-ultrafast | 1.43s | 4139 | $0.00260 |
| 4 | patch generation | auto | glm-5p3 | 4.67s | 4108 | $0.00719 |
| | **Total** | | | **11.68s** | **18953** | **$0.01795** |

## Log triage

78 log lines → 6 error events → 2 distinct error signature(s).

| Cluster | Count | Signature | Top frame | Observed fields |
| --- | --- | --- | --- | --- |
| C2 | 5 | TypeError: Cannot read properties of undefined (reading 'baseFee') | src/shipping.js:33 getShippingQuote | country=KH(5); items=1(2)\|2(3); status=500(5) |
| C1 | 1 | order=ORD-10477 rejected status=400 reason=UNSUPPORTED_COUNTRY: ZZ | — | country=ZZ(1); items=1(1); status=400(1); reason=UNSUPPORTED_COUNTRY:(1) |
