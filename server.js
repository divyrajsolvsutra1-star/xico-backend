import "dotenv/config";
import app from "./app.js";
import { connectDatabase } from "./config/db.js";
import { ensureInitialData } from "./seed/initialData.js";
import mongoose from "mongoose";

const port = process.env.PORT === undefined ? 4000 : Number(process.env.PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error(
    "PORT must be a valid numeric TCP port; use the port assigned by the hosting platform.",
  );
}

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
