import { Redis } from "ioredis";
import { config } from "./env.js";

export const redis = new Redis(config.LUMORA_REDIS_URL, {
  maxRetriesPerRequest: null,
  lazyConnect: true,
});

export async function connectRedis(): Promise<void> {
  await redis.connect();
  await redis.ping();
}
