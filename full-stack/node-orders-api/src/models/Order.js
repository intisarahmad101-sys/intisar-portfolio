const { Schema, model } = require("mongoose");

const STATUSES = ["pending", "paid", "fulfilled", "cancelled", "refunded"];

// Allowed status changes; anything else is rejected with a clear message.
const TRANSITIONS = {
  pending: ["paid", "cancelled"],
  paid: ["fulfilled", "refunded"],
  fulfilled: ["refunded"],
  cancelled: [],
  refunded: [],
};

const lineSchema = new Schema(
  {
    sku: { type: String, required: true },
    name: { type: String, required: true },
    qty: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const orderSchema = new Schema(
  {
    customerUid: { type: String, required: true, index: true },
    customerEmail: { type: String },
    items: { type: [lineSchema], validate: (v) => v.length > 0 },
    subtotal: { type: Number, required: true },
    vat: { type: Number, required: true },
    total: { type: Number, required: true },
    currency: { type: String, default: "AED" },
    status: { type: String, enum: STATUSES, default: "pending", index: true },
    history: [{ _id: false, status: String, at: { type: Date, default: Date.now }, by: String }],
    idempotencyKey: { type: String },
    shipping: {
      name: String,
      phone: String,
      line1: String,
      city: String,
      country: { type: String, default: "AE" },
    },
  },
  { timestamps: true },
);

orderSchema.index(
  { customerUid: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

orderSchema.methods.canMoveTo = function canMoveTo(next) {
  return TRANSITIONS[this.status].includes(next);
};

module.exports = model("Order", orderSchema);
module.exports.STATUSES = STATUSES;
module.exports.TRANSITIONS = TRANSITIONS;
