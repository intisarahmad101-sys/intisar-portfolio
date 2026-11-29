const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const request = require("supertest");
const { MongoMemoryServer } = require("mongodb-memory-server");
const { createApp } = require("../src/app");
const Product = require("../src/models/Product");
const Order = require("../src/models/Order");

// Fake verifier standing in for firebase-admin: token "uid:<id>[:admin]".
const verifyIdToken = async (token) => {
  const [kind, uid, role] = token.split(":");
  if (kind !== "uid") throw new Error("bad token");
  return { uid, email: `${uid}@example.com`, admin: role === "admin" };
};
const as = (uid, admin = false) => ({ Authorization: `Bearer uid:${uid}${admin ? ":admin" : ""}` });
const shipping = { name: "Ayesha Khan", phone: "+971 50 555 0111", line1: "Villa 12, Street 4", city: "Dubai" };

let mongo;
let app;

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Order.syncIndexes();
  app = createApp({ verifyIdToken, rateLimitPerMinute: 1000 });
});
after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
beforeEach(async () => {
  await Promise.all([Product.deleteMany({}), Order.deleteMany({})]);
  await Product.create([
    { sku: "TEA-KARAK-250", name: "Karak tea blend 250 g", price: 2900, stock: 10 },
    { sku: "MUG-CERAMIC", name: "Ceramic mug", price: 3500, stock: 2 },
    { sku: "OLD-ITEM", name: "Discontinued", price: 100, stock: 5, active: false },
  ]);
});

const stockOf = async (sku) => (await Product.findOne({ sku })).stock;
const order = (uid, items, headers = {}) =>
  request(app).post("/orders").set(as(uid)).set(headers).send({ items, shipping });

test("public catalogue hides inactive products", async () => {
  const res = await request(app).get("/products").expect(200);
  assert.deepEqual(res.body.map((p) => p.sku), ["MUG-CERAMIC", "TEA-KARAK-250"]);
});

test("orders require a valid Firebase token", async () => {
  await request(app).get("/orders").expect(401);
  const res = await request(app).get("/orders").set("Authorization", "Bearer garbage").expect(401);
  assert.match(res.body.error, /Sign in again/);
});

test("prices come from the catalogue, VAT is added and stock is reserved", async () => {
  const res = await order("ayesha", [
    { sku: "tea-karak-250", qty: 2 },
    { sku: "MUG-CERAMIC", qty: 1 },
    { sku: "TEA-KARAK-250", qty: 1 },
  ]).expect(201);
  assert.equal(res.body.items.length, 2); // duplicate lines merged
  assert.equal(res.body.subtotal, 3 * 2900 + 3500);
  assert.equal(res.body.vat, Math.round(12200 * 0.05));
  assert.equal(res.body.total, 12200 + 610);
  assert.equal(await stockOf("TEA-KARAK-250"), 7);
});

test("insufficient stock rolls back every line and explains what is left", async () => {
  const res = await order("ayesha", [
    { sku: "TEA-KARAK-250", qty: 3 },
    { sku: "MUG-CERAMIC", qty: 5 },
  ]).expect(409);
  assert.equal(res.body.sku, "MUG-CERAMIC");
  assert.equal(res.body.available, 2);
  assert.equal(await stockOf("TEA-KARAK-250"), 10);
});

test("concurrent orders cannot oversell the last items", async () => {
  const results = await Promise.all(
    ["a", "b", "c", "d"].map((uid) => order(uid, [{ sku: "MUG-CERAMIC", qty: 1 }])),
  );
  assert.equal(results.filter((r) => r.status === 201).length, 2);
  assert.equal(results.filter((r) => r.status === 409).length, 2);
  assert.equal(await stockOf("MUG-CERAMIC"), 0);
});

test("idempotency key makes retries safe", async () => {
  const h = { "Idempotency-Key": "checkout-7f3a" };
  const first = await order("ayesha", [{ sku: "TEA-KARAK-250", qty: 1 }], h).expect(201);
  const retry = await order("ayesha", [{ sku: "TEA-KARAK-250", qty: 1 }], h).expect(200);
  assert.equal(retry.body._id, first.body._id);
  assert.equal(await stockOf("TEA-KARAK-250"), 9);
});

test("validation errors list each field", async () => {
  const res = await request(app)
    .post("/orders")
    .set(as("ayesha"))
    .send({ items: [], shipping: { ...shipping, phone: "call me" } })
    .expect(422);
  const fields = res.body.issues.map((i) => i.field);
  assert.ok(fields.includes("items") && fields.includes("shipping.phone"), fields.join());
});

test("inactive product cannot be ordered", async () => {
  await order("ayesha", [{ sku: "OLD-ITEM", qty: 1 }]).expect(422);
});

test("customers only see and cancel their own orders; cancel restocks once", async () => {
  const { body } = await order("ayesha", [{ sku: "TEA-KARAK-250", qty: 4 }]).expect(201);
  await request(app).get(`/orders/${body._id}`).set(as("bilal")).expect(404);
  await request(app).post(`/orders/${body._id}/cancel`).set(as("bilal")).expect(404);
  await request(app).post(`/orders/${body._id}/cancel`).set(as("ayesha")).expect(200);
  await request(app).post(`/orders/${body._id}/cancel`).set(as("ayesha")).expect(409);
  assert.equal(await stockOf("TEA-KARAK-250"), 10);
  const mine = await request(app).get("/orders").set(as("ayesha")).expect(200);
  assert.equal(mine.body.total, 1);
});

test("admin moves orders through allowed states only", async () => {
  const { body } = await order("ayesha", [{ sku: "TEA-KARAK-250", qty: 1 }]).expect(201);
  const url = `/orders/${body._id}/status`;
  await request(app).patch(url).set(as("ayesha")).send({ status: "paid" }).expect(403);
  const bad = await request(app).patch(url).set(as("ops", true)).send({ status: "fulfilled" }).expect(409);
  assert.deepEqual(bad.body.allowed, ["paid", "cancelled"]);
  await request(app).patch(url).set(as("ops", true)).send({ status: "paid" }).expect(200);
  const done = await request(app).patch(url).set(as("ops", true)).send({ status: "fulfilled" }).expect(200);
  assert.deepEqual(done.body.history.map((h) => h.status), ["pending", "paid", "fulfilled"]);
});

test("admin summary aggregates paid revenue and top products", async () => {
  const ids = [];
  for (const qty of [1, 2]) ids.push((await order("ayesha", [{ sku: "TEA-KARAK-250", qty }])).body._id);
  await order("bilal", [{ sku: "MUG-CERAMIC", qty: 1 }]);
  for (const id of ids) await request(app).patch(`/orders/${id}/status`).set(as("ops", true)).send({ status: "paid" });
  await request(app).get("/admin/summary").set(as("ayesha")).expect(403);
  const res = await request(app).get("/admin/summary").set(as("ops", true)).expect(200);
  assert.deepEqual(res.body.status, { paid: 2, pending: 1 });
  assert.equal(res.body.revenueByDay[0].revenue, 3 * 2900 + Math.round(2900 * 0.05) + Math.round(5800 * 0.05));
  assert.deepEqual(res.body.topProducts[0], { sku: "TEA-KARAK-250", name: "Karak tea blend 250 g", units: 3 });
});

test("unknown routes and bad JSON get helpful errors", async () => {
  const nf = await request(app).get("/nope").expect(404);
  assert.match(nf.body.error, /No route for GET \/nope/);
  await request(app).post("/orders").set(as("a")).set("Content-Type", "application/json").send("{bad").expect(400);
});
