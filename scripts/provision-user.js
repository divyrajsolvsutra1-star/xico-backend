import "dotenv/config";
import mongoose from "mongoose";
import { connectDatabase } from "../config/db.js";
import { User } from "../models/User.js";
import { hashPassword } from "../services/passwords.js";

const email = process.env.AUTH_EMAIL?.trim().toLowerCase();
const password = process.env.AUTH_PASSWORD;

if (!email || !password) {
  throw new Error(
    "Set AUTH_EMAIL and AUTH_PASSWORD temporarily to provision the database user.",
  );
}

await connectDatabase();
try {
  const credentials = await hashPassword(password);
  await User.updateOne(
    { email },
    { $set: { email, ...credentials } },
    { upsert: true, runValidators: true },
  );
  console.log("Login account saved with a hashed password.");
} finally {
  await mongoose.disconnect();
}
