const express = require("express");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const Product = require("./models/Product");
const ordersRouter = require("./routes/orders");
const adminRouter = require("./routes/admin");
const { firebaseAuth, requireAdmin } = require("./middleware/auth");
const { errorHandler } = require("./middleware/errors");

function createApp({ verifyIdToken, rateLimitPerMinute = 120 }) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(express.json({ limit: "100kb" }));
  app.use(rateLimit({ windowMs: 60_000, limit: rateLimitPerMinute, standardHeaders: "draft-8", legacyHeaders: false }));

  app.get("/health", (req, res) => res.json({ status: "ok" }));
  app.get("/products", async (req, res) => {
    res.json(await Product.find({ active: true }).select("sku name price stock -_id").sort({ sku: 1 }));
  });

  const auth = firebaseAuth(verifyIdToken);
  app.use("/orders", auth, ordersRouter);
  app.use("/admin", auth, requireAdmin, adminRouter);

  app.use((req, res) => res.status(404).json({ error: `No route for ${req.method} ${req.path}.` }));
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
