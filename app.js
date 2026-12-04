import cors from "cors";
import express from "express";
import mongoose from "mongoose";
import apiRouter from "./routes/api.js";

const app = express();
const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable("x-powered-by");
app.use(
  cors({
    origin: allowedOrigins,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", (_request, response) => {
  const databaseConnected = mongoose.connection.readyState === 1;

  response.status(databaseConnected ? 200 : 503).json({
    status: databaseConnected ? "ok" : "unavailable",
    database: databaseConnected ? "connected" : "disconnected",
  });
});

app.use("/api", apiRouter);

app.use((error, _request, response, _next) => {
  if (error?.code === 11000) {
    return response.status(409).json({
      error: "Duplicate entry already exists.",
    });
  }
  const status = error?.status || (error?.name === "ValidationError" ? 400 : 500);
  const message = error?.message || "Internal server error";
  if (status >= 500) {
    console.error("API error:", error);
  }
  return response.status(status).json({ error: message });
});

app.use((_request, response) => {
  response.status(404).json({ error: "Not found" });
});

export default app;
