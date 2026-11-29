const express = require("express");
const { z } = require("zod");
const Order = require("../models/Order");
const Product = require("../models/Product");
const { HttpError } = require("../middleware/errors");
const { requireAdmin } = require("../middleware/auth");

const VAT_RATE = 0.05; // UAE VAT

const createSchema = z.object({
  items: z
    .array(z.object({ sku: z.string().trim().toUpperCase().min(1), qty: z.number().int().min(1).max(100) }))
    .min(1, "Add at least one item.")
    .max(50),
  shipping: z.object({
    name: z.string().trim().min(2),
    phone: z.string().regex(/^\+?[0-9 ]{7,20}$/, "Use a phone number like +971 50 555 0123."),
    line1: z.string().trim().min(3),
    city: z.string().trim().min(2),
    country: z.string().length(2).default("AE"),
  }),
});

const statusSchema = z.object({ status: z.enum(Order.STATUSES) });

async function reserveStock(lines) {
  const reserved = [];
  for (const { sku, qty } of lines) {
    // Atomic check-and-decrement: succeeds only if enough stock is left at this instant.
    const p = await Product.findOneAndUpdate(
      { sku, active: true, stock: { $gte: qty } },
      { $inc: { stock: -qty } },
      { new: true },
    );
    if (!p) {
      await releaseStock(reserved);
      const exists = await Product.findOne({ sku });
      if (!exists || !exists.active) throw new HttpError(422, `Product ${sku} is not available.`);
      throw new HttpError(409, `Only ${exists.stock} left of ${sku}. Reduce the quantity and try again.`, {
        sku,
        available: exists.stock,
      });
    }
    reserved.push({ sku, qty, name: p.name, unitPrice: p.price });
  }
  return reserved;
}

async function releaseStock(lines) {
  await Promise.all(lines.map(({ sku, qty }) => Product.updateOne({ sku }, { $inc: { stock: qty } })));
}

function merge(items) {
  const bySku = new Map();
  for (const { sku, qty } of items) bySku.set(sku, (bySku.get(sku) || 0) + qty);
  return [...bySku].map(([sku, qty]) => ({ sku, qty }));
}

async function loadOrder(req) {
  const order = await Order.findById(req.params.id);
  if (!order || (order.customerUid !== req.user.uid && !req.user.admin)) throw new HttpError(404, "Order not found.");
  return order;
}

const router = express.Router();

router.post("/", async (req, res) => {
  const body = createSchema.parse(req.body);
  const key = req.get("idempotency-key");
  if (key) {
    const existing = await Order.findOne({ customerUid: req.user.uid, idempotencyKey: key });
    if (existing) return res.status(200).json(existing); // safe retry after a network timeout
  }
  const lines = await reserveStock(merge(body.items));
  const subtotal = lines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0);
  const vat = Math.round(subtotal * VAT_RATE);
  try {
    const order = await Order.create({
      customerUid: req.user.uid,
      customerEmail: req.user.email,
      items: lines,
      subtotal,
      vat,
      total: subtotal + vat,
      shipping: body.shipping,
      idempotencyKey: key,
      history: [{ status: "pending", by: req.user.uid }],
    });
    return res.status(201).location(`/orders/${order.id}`).json(order);
  } catch (err) {
    await releaseStock(lines);
    if (err.code === 11000 && key) {
      return res.status(200).json(await Order.findOne({ customerUid: req.user.uid, idempotencyKey: key }));
    }
    throw err;
  }
});

router.get("/", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const filter = req.user.admin && req.query.all === "true" ? {} : { customerUid: req.user.uid };
  if (req.query.status) filter.status = String(req.query.status);
  const [data, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Order.countDocuments(filter),
  ]);
  res.json({ data, page, limit, total });
});

router.get("/:id", async (req, res) => res.json(await loadOrder(req)));

router.post("/:id/cancel", async (req, res) => {
  const order = await loadOrder(req);
  if (order.status !== "pending") {
    throw new HttpError(409, `This order is ${order.status} and can't be cancelled here. Contact support for a refund.`);
  }
  // Conditional update so two cancel clicks can't both restock.
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: "pending" },
    { status: "cancelled", $push: { history: { status: "cancelled", by: req.user.uid } } },
    { new: true },
  );
  if (!updated) throw new HttpError(409, "The order changed while cancelling. Refresh and try again.");
  await releaseStock(order.items);
  res.json(updated);
});

router.patch("/:id/status", requireAdmin, async (req, res) => {
  const { status } = statusSchema.parse(req.body);
  const order = await loadOrder(req);
  if (!order.canMoveTo(status)) {
    throw new HttpError(409, `Can't move an order from ${order.status} to ${status}.`, {
      allowed: Order.TRANSITIONS[order.status],
    });
  }
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: order.status },
    { status, $push: { history: { status, by: req.user.uid } } },
    { new: true },
  );
  if (!updated) throw new HttpError(409, "The order changed meanwhile. Refresh and try again.");
  if (status === "cancelled") await releaseStock(order.items);
  res.json(updated);
});

module.exports = router;
