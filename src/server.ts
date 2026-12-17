import "dotenv/config";
import { createApp } from "./app";
import { initStore } from "./store";

const PORT = Number(process.env.PORT) || 5000;

async function start() {
  await initStore(process.env.MONGO_URI);
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

process.on("unhandledRejection", (err) => {
  console.error("UNHANDLED REJECTION:", err);
});

start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
