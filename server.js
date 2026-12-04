import "dotenv/config";
import app from "./app.js";
import { connectDatabase } from "./config/db.js";
import { ensureInitialData } from "./seed/initialData.js";
import mongoose from "mongoose";

const port = Number(process.env.PORT) || 4000;

async function startServer() {
  await connectDatabase();
  await ensureInitialData();

  const server = app.listen(port, () => {
    console.log(`Xico API listening on port ${port}.`);
  });

  const shutdown = (signal) => {
    console.log(`${signal} received. Shutting down...`);
    server.close(async (error) => {
      if (error) {
        console.error("Failed to close the HTTP server:", error);
        process.exitCode = 1;
      }

      try {
        await mongoose.disconnect();
      } catch (disconnectError) {
        console.error("Failed to disconnect from MongoDB:", disconnectError);
        process.exitCode = 1;
      }
    });
  };

  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
}

startServer().catch((error) => {
  console.error("Failed to start Xico API:", error);
  process.exitCode = 1;
});
