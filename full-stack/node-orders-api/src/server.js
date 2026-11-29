const mongoose = require("mongoose");
const { initializeApp, applicationDefault } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { createApp } = require("./app");

const { MONGODB_URI = "mongodb://localhost:27017/shop", PORT = 4000, FIREBASE_PROJECT_ID } = process.env;

async function main() {
  // Credentials come from GOOGLE_APPLICATION_CREDENTIALS (service account JSON) or the cloud runtime.
  initializeApp({ credential: applicationDefault(), projectId: FIREBASE_PROJECT_ID });
  const auth = getAuth();
  await mongoose.connect(MONGODB_URI);
  const app = createApp({ verifyIdToken: (token) => auth.verifyIdToken(token, true) });
  const server = app.listen(PORT, () => console.log(`orders API listening on :${PORT}`));

  const shutdown = async () => {
    server.close();
    await mongoose.disconnect();
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((err) => {
  console.error("Startup failed:", err.message);
  process.exit(1);
});
