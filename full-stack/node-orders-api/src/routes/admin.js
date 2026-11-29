const express = require("express");
const Order = require("../models/Order");

const router = express.Router();

// Sales summary for the dashboard: revenue per day and order counts per status.
router.get("/summary", async (req, res) => {
  const days = Math.min(90, Math.max(1, Number(req.query.days) || 30));
  const since = new Date(Date.now() - days * 86400000);
  const [byStatus, byDay, topProducts] = await Promise.all([
    Order.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: "$status", orders: { $sum: 1 } } }]),
    Order.aggregate([
      { $match: { createdAt: { $gte: since }, status: { $in: ["paid", "fulfilled"] } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "Asia/Dubai" } },
          revenue: { $sum: "$total" },
          orders: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Order.aggregate([
      { $match: { createdAt: { $gte: since }, status: { $in: ["paid", "fulfilled"] } } },
      { $unwind: "$items" },
      { $group: { _id: "$items.sku", name: { $first: "$items.name" }, units: { $sum: "$items.qty" } } },
      { $sort: { units: -1 } },
      { $limit: 5 },
    ]),
  ]);
  res.json({
    days,
    status: Object.fromEntries(byStatus.map((s) => [s._id, s.orders])),
    revenueByDay: byDay.map((d) => ({ day: d._id, revenue: d.revenue, orders: d.orders })),
    topProducts: topProducts.map((p) => ({ sku: p._id, name: p.name, units: p.units })),
  });
});

module.exports = router;
