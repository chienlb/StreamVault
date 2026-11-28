require("dotenv/config");
require("reflect-metadata");
const assert = require("node:assert/strict");
const { setTimeout: delay } = require("node:timers/promises");
const { AccountsService } = require("../dist/accounts.service");
const { randomUUID } = require("node:crypto");
const { test } = require("node:test");
const { ValidationPipe } = require("@nestjs/common");
const { NestFactory } = require("@nestjs/core");
const Stripe = require("stripe");
const { DataSource } = require("typeorm");
const { AppModule } = require("../dist/app.module");
const { BillingService } = require("../dist/billing.service");
const { Account, AccountSession } = require("../dist/entities/account.entity");

const stripeSecret = "whsec_streamvault_fixture";
const demoKey = "sk_test_streamvault_fixture";

test("account, checkout, license fulfillment, and device revocation", {
  skip: process.env.RUN_POSTGRES_INTEGRATION !== "1", timeout: 60_000,
}, async (t) => {
  process.env.STRIPE_WEBHOOK_SECRET = stripeSecret;
  process.env.STRIPE_SECRET_KEY = demoKey;
  process.env.STRIPE_PRO_PRICE_ID = "price_streamvault_pro";
  process.env.STRIPE_LIFETIME_PRICE_ID = "price_streamvault_lifetime";
  process.env.WEB_APP_ORIGIN = "http://localhost:3000";

  const api = await NestFactory.create(AppModule, {rawBody: true, logger: ["error"]});
  api.useGlobalPipes(new ValidationPipe({whitelist: true, transform: true}));
  await api.listen(0, "127.0.0.1");
  const base = await api.getUrl();
  const db = api.get(DataSource);

  const stripe = new Stripe(demoKey);
  let sessionId = "cs_" + randomUUID();
  let intent = "pi_" + randomUUID();
  let checkout;
  let refunded = false;
  stripe.checkout.sessions.create = async (params) => {
    checkout = params;
    return {id: sessionId, url: "https://checkout.stripe.com/pay/test"};
  };
  stripe.paymentIntents.retrieve = async (id) => {
    assert.equal(id, intent);
    return {status: "succeeded", latest_charge: {refunded}};
  };
  api.get(BillingService).stripe = () => stripe;

  async function apiCall(path, status, {method = "GET", body, cookie, csrf = true, signature} = {}) {
    const headers = {"Content-Type": "application/json"};
    if (cookie) headers.Cookie = cookie;
    if (csrf) headers["X-StreamVault-Account"] = "1";
    if (signature) headers["Stripe-Signature"] = signature;
    const response = await fetch(base + path, {
      method, headers, body: body === undefined ? undefined :
        typeof body === "string" ? body : JSON.stringify(body),
    });
    const data = await response.json();
    assert.equal(response.status, status, path + " " + JSON.stringify(data));
    return {data, rawCookie: response.headers.get("set-cookie")};
  }

  const email = "TEST-" + randomUUID() + "@example.com";
  const password = "long-test-password";
  t.after(async () => {
    try {
      const account = await db.getRepository(Account).findOneBy({email: email.toLowerCase()});
      if (!account) return;
      await db.query('DELETE FROM licenses WHERE "accountId" = $1', [account.id]);
      await db.getRepository(AccountSession).delete({accountId: account.id});
      await db.getRepository(Account).delete(account.id);
    } finally {
      await api.close();
    }
  });

  await apiCall("/account", 401);
  await apiCall("/account/register", 403, {method: "POST", body: {email, name: "Test", password}, csrf: false});
  const registration = await apiCall("/account/register", 201, {method: "POST", body: {email, name: "Test", password}});
  assert.match(registration.rawCookie, /HttpOnly/i);
  const firstCookie = registration.rawCookie.split(";")[0];
  await apiCall("/account/register", 409, {method: "POST", body: {email, name: "Duplicate", password}});
  await apiCall("/account/login", 401, {method: "POST", body: {email, password: "incorrect"}});
  const login = await apiCall("/account/login", 200, {method: "POST", body: {email, password, remember: true}});
  assert.match(login.rawCookie, /Max-Age=2592000/i);
  const cookie = login.rawCookie.split(";")[0];

  await apiCall("/account/profile", 200, {method: "PATCH", body: {name: "Updated"}, cookie});
  const dashboard = await apiCall("/account", 200, {cookie});
  assert.equal(dashboard.data.name, "Updated");
  assert.equal(dashboard.data.email, email.toLowerCase());
  await apiCall("/account/trial", 201, {method: "POST", cookie});
  await apiCall("/account/trial", 409, {method: "POST", cookie});

  const payment = await apiCall("/account/checkout", 201, {method: "POST", body: {plan: "pro"}, cookie});
  assert.equal(payment.data.url, "https://checkout.stripe.com/pay/test");
  assert.equal(checkout.mode, "payment");
  assert.deepEqual(checkout.line_items, [{price: "price_streamvault_pro", quantity: 1}]);
  assert.equal((await apiCall("/account", 200, {cookie})).data.licenses.length, 1);

  async function webhook(type, object, status = 200, validSignature = true) {
    const payload = JSON.stringify({type, created: Math.floor(Date.now() / 1000), data: {object}});
    const signature = validSignature ?
      stripe.webhooks.generateTestHeaderString({payload, secret: stripeSecret}) : "invalid";
    return apiCall("/billing/stripe/webhook", status, {method: "POST", body: payload, signature});
  }
  const session = {id: sessionId, mode: "payment", payment_status: "paid",
    payment_intent: intent, metadata: checkout.metadata};
  await webhook("checkout.session.completed", session, 400, false);
  await webhook("checkout.session.completed", {...session, payment_status: "unpaid"});
  assert.equal((await apiCall("/account", 200, {cookie})).data.licenses.length, 1);
  await Promise.all([webhook("checkout.session.async_payment_succeeded", session),
    webhook("checkout.session.async_payment_succeeded", session)]);
  const licenses = (await apiCall("/account", 200, {cookie})).data.licenses;
  assert.equal(licenses.length, 2);
  assert.ok(licenses.find((license) => license.tier === "trial"));
  const pro = licenses.find((license) => license.tier === "pro");
  assert.ok(Date.parse(pro.expiresAt) > Date.now());

  const device = {licenseKey: pro.key, deviceId: "test-device-id", deviceName: "Test Desktop"};
  const activation = await apiCall("/licenses/activate", 201, {method: "POST", body: device});
  assert.equal(activation.data.entitlement.tier, "pro");
  const activated = (await apiCall("/account", 200, {cookie})).data.licenses.find((license) => license.id === pro.id);
  assert.equal(activated.devices[0].deviceName, "Test Desktop");
  await apiCall("/account/licenses/" + pro.id + "/devices/" + activated.devices[0].id, 200, {method: "DELETE", cookie});
  await apiCall("/licenses/validate", 403, {method: "POST", body: {token: activation.data.token, deviceId: device.deviceId}});

  refunded = true;
  await webhook("charge.refunded", {refunded: true, payment_intent: intent});
  await webhook("checkout.session.completed", session);
  assert.equal((await apiCall("/account", 200, {cookie})).data.licenses.find((license) => license.id === pro.id).active, false);
  await apiCall("/licenses/activate", 404, {method: "POST", body: device});

  sessionId = "cs_" + randomUUID();
  intent = "pi_" + randomUUID();
  refunded = false;
  await apiCall("/account/checkout", 201, {method: "POST", body: {plan: "lifetime"}, cookie});
  assert.deepEqual(checkout.line_items, [{price: "price_streamvault_lifetime", quantity: 1}]);
  await webhook("checkout.session.completed", {...session, id: sessionId, payment_intent: intent, metadata: checkout.metadata});
  const lifetime = (await apiCall("/account", 200, {cookie})).data.licenses.find((license) => license.tier === "lifetime");
  assert.equal(lifetime.expiresAt, null);
  assert.equal(lifetime.active, true);

  await apiCall("/account/password", 200, {method: "POST", body: {current: password, password: password + "-new"}, cookie});
  await apiCall("/account", 401, {cookie});
  await apiCall("/account", 401, {cookie: firstCookie});
  await apiCall("/account/login", 401, {method: "POST", body: {email, password}});
  const lastLogin = await apiCall("/account/login", 200, {method: "POST", body: {email, password: password + "-new"}});
  const lastCookie = lastLogin.rawCookie.split(";")[0];
  process.env.RESEND_API_KEY = "reset-fixture-key";
  process.env.PASSWORD_RESET_FROM = "StreamVault <accounts@example.com>";
  const delivered = [];
  api.get(AccountsService).sendPasswordResetEmail = async (recipient, from, key, url) => {
    delivered.push({recipient, url: new URL(url)});
  };
  const unknown = await apiCall("/account/forgot-password", 202, {method: "POST", body: {email: "missing-" + email}});
  const resetRequest = await apiCall("/account/forgot-password", 202, {method: "POST", body: {email}});
  assert.deepEqual(unknown.data, resetRequest.data);
  for (let attempt = 0; attempt < 40 && delivered.length === 0; attempt++) await delay(50);
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].recipient, email.toLowerCase());
  assert.equal(delivered[0].url.search, "");
  const token = new URLSearchParams(delivered[0].url.hash.slice(1)).get("token");
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  const row = await db.getRepository(Account).findOneByOrFail({email: email.toLowerCase()});
  assert.notEqual(row.resetTokenHash, token);
  assert.equal(row.resetTokenHash.length, 64);
  await db.getRepository(Account).update(row.id, {resetExpiresAt: new Date(0)});
  await apiCall("/account/reset-password", 400, {method: "POST", body: {token, password: password + "-reset"}});
  await apiCall("/account/forgot-password", 202, {method: "POST", body: {email}});
  for (let attempt = 0; attempt < 40 && delivered.length < 2; attempt++) await delay(50);
  assert.equal(delivered.length, 2);
  const freshToken = new URLSearchParams(delivered[1].url.hash.slice(1)).get("token");
  await apiCall("/account/reset-password", 200, {method: "POST", body: {token: freshToken, password: password + "-reset"}});
  await apiCall("/account/reset-password", 400, {method: "POST", body: {token: freshToken, password: password + "-again"}});
  await apiCall("/account", 401, {cookie: lastCookie});
  await apiCall("/account/login", 401, {method: "POST", body: {email, password: password + "-new"}});
  const resetLogin = await apiCall("/account/login", 200, {method: "POST", body: {email, password: password + "-reset"}});
  await apiCall("/account/logout", 200, {method: "POST", cookie: resetLogin.rawCookie.split(";")[0]});
  await apiCall("/account", 401, {cookie: lastCookie});
});
