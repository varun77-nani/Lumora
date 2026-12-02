import mongoose from "mongoose";
import { config } from "./env.js";

export async function connectDB(): Promise<void> {
  await mongoose.connect(config.LUMORA_MONGO_URI, {
    autoIndex: config.NODE_ENV !== "production",
  });
}
