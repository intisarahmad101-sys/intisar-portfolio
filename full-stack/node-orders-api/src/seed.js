// Sample catalogue for a fictional store. Prices are in fils (1 AED = 100 fils).
const mongoose = require("mongoose");
const Product = require("./models/Product");

const PRODUCTS = [
  { sku: "TEA-KARAK-250", name: "Karak tea blend 250 g", price: 2900, stock: 120 },
  { sku: "DATE-MEDJ-1KG", name: "Medjool dates 1 kg", price: 7500, stock: 40 },
  { sku: "MUG-CERAMIC", name: "Ceramic mug, sand glaze", price: 3500, stock: 60 },
  { sku: "SAFFRON-2G", name: "Saffron threads 2 g", price: 4900, stock: 25 },
];

(async () => {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://localhost:27017/shop");
  for (const p of PRODUCTS) await Product.updateOne({ sku: p.sku }, { $set: p }, { upsert: true });
  console.log(`Seeded ${PRODUCTS.length} products`);
  await mongoose.disconnect();
})();
