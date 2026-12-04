import "dotenv/config";
import app from "./app.js";
import { connectDatabase } from "./config/db.js";
import { ensureInitialData } from "./seed/initialData.js";
import mongoose from "mongoose";

const configuredPort = process.env.PORT?.trim();
const parsedPort = configuredPort ? Number(configuredPort) : 4000;
const validPort =
  Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535;
const port = validPort ? parsedPort : 4000;

if (configuredPort && !validPort) {
  console.warn(
    "Ignoring invalid PORT; using 4000. Remove the custom PORT override or set a numeric TCP port.",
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
