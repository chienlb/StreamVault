require("dotenv/config");
const assert = require("node:assert/strict");
const {randomUUID} = require("node:crypto");
const {setTimeout: delay} = require("node:timers/promises");
const Stripe = require("stripe");

async function waitFor(label, check, timeoutMs) {
  const until = Date.now() + timeoutMs;
  do {
    const value = await check();
    if (value) return value;
    await delay(1500);
  } while (Date.now() < until);
  throw new Error("Timed out waiting for " + label);
}

async function main() {
  const key = process.env.STRIPE_TEST_SECRET_KEY ?? "";
  assert.match(key, /^sk_test_/, "Set STRIPE_TEST_SECRET_KEY to a Stripe sandbox key.");
  const api = new URL(process.env.STRIPE_SMOKE_API_URL || "http://127.0.0.1:3100");
  assert.ok(api.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(api.hostname),
    "Run the smoke check against a local API with a fresh test database.");
  const stripe = new Stripe(key, {timeout: 10_000, maxNetworkRetries: 1});
  const plan = process.env.STRIPE_SMOKE_PLAN || "pro";
  assert.ok(["pro", "lifetime"].includes(plan), "Use pro or lifetime.");

  async function call(path, status, {body, cookie, method = body === undefined ? "GET" : "POST"} = {}) {
    const headers = {"Content-Type": "application/json", "X-StreamVault-Account": "1"};
    if (cookie) headers.Cookie = cookie;
    const response = await fetch(new URL(path, api), {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "error", signal: AbortSignal.timeout(20_000),
    });
    assert.equal(response.status, status, "Unexpected response from " + path);
    return {data: await response.json(), cookie: response.headers.get("set-cookie")?.split(";")[0]};
  }

  const email = "stripe-smoke-" + randomUUID() + "@example.com";
  const account = await call("/account/register", 201, {
    body: {name: "Stripe sandbox smoke", email, password: randomUUID()},
  });
  assert.ok(account.cookie, "Account did not return a session.");
  const cookie = account.cookie;
  const checkout = await call("/account/checkout", 201, {cookie, body: {plan}});
  const paymentURL = new URL(checkout.data.url);
  assert.equal(paymentURL.origin, "https://checkout.stripe.com");
  const sessionId = paymentURL.pathname.match(/\bcs_test_[A-Za-z0-9]+\b/)?.[0];
  assert.ok(sessionId, "Checkout did not return a test-mode session.");
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  assert.equal(session.livemode, false);
  assert.equal(session.metadata?.plan, plan);
  assert.equal(session.customer_email, email);
  console.log("Open the test Checkout URL and complete payment with a Stripe test card:");
  console.log(paymentURL.href);
  console.log("Waiting up to five minutes for the payment and Stripe CLI webhook.");

  const paid = await waitFor("test Checkout to be paid", async () => {
    const current = await stripe.checkout.sessions.retrieve(sessionId);
    return current.payment_status === "paid" && current;
  }, 300_000);
  assert.equal(paid.livemode, false);
  assert.equal(typeof paid.payment_intent, "string");
  let refund;
  try {
    const license = await waitFor("the license issued by Stripe webhook delivery", async () => {
      const {data} = await call("/account", 200, {cookie});
      const matches = data.licenses.filter((entry) => entry.tier === plan);
      assert.ok(matches.length <= 1, "Duplicate purchase license.");
      return matches.find((entry) => entry.active);
    }, 45_000);
    const device = {licenseKey: license.key, deviceId: randomUUID(), deviceName: "Stripe sandbox verification"};
    const {data: activation} = await call("/licenses/activate", 201, {body: device});
    assert.equal(activation.entitlement.tier, plan);
    const validate = {token: activation.token, deviceId: device.deviceId};
    await call("/licenses/validate", 201, {body: validate});

    refund = await stripe.refunds.create({payment_intent: paid.payment_intent}, {
      idempotencyKey: "streamvault-smoke-" + sessionId,
    });
    assert.equal(refund.livemode, false);
    await waitFor("the refund webhook to deactivate the license", async () => {
      const {data} = await call("/account", 200, {cookie});
      return data.licenses.some((entry) => entry.id === license.id && !entry.active);
    }, 45_000);
    await call("/licenses/validate", 403, {body: validate});
    console.log("Stripe sandbox card payment, one license, device activation, full refund, and revocation verified.");
  } finally {
    if (!refund) {
      await stripe.refunds.create({payment_intent: paid.payment_intent}, {
        idempotencyKey: "streamvault-smoke-" + sessionId,
      });
    }
  }
}
main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
