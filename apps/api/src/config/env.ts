import { existsSync } from "node:fs";
import { config as loadEnv } from "dotenv";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const rootEnvPath = fileURLToPath(new URL("../../../../.env", import.meta.url));
const apiEnvPath = fileURLToPath(new URL("../../.env", import.meta.url));
loadEnv({ path: existsSync(rootEnvPath) ? rootEnvPath : apiEnvPath });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5000),
  LUMORA_MONGO_URI: z.string().url(),
  LUMORA_REDIS_URL: z.string().url().default("redis://localhost:6379"),
  LUMORA_JWT_ACCESS_SECRET: z.string().min(32),
  LUMORA_JWT_REFRESH_SECRET: z.string().min(32),
  LUMORA_TOTP_ENCRYPTION_KEY: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().min(32).optional(),
  ),
  FIREBASE_PROJECT_ID: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().min(1).optional(),
  ),
  FIREBASE_SERVICE_ACCOUNT_JSON: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().min(1).optional(),
  ),
  LUMORA_CORS_ORIGINS: z.string().default("http://localhost:5173"),
  LUMORA_COOKIE_SECURE: z.string().default("false"),
  LUMORA_AI_BASE_URL: z.string().url().default("http://localhost:8000"),
  LUMORA_AI_INTERNAL_API_KEY: z.string().optional(),
  LUMORA_CLOUDINARY_URL: z.preprocess(
    (value) => typeof value === "string" && value.trim() !== ""
      ? value
      : process.env.CLOUDINARY_URL || undefined,
    z.string().url().optional(),
  ),
  LUMORA_FRONTEND_URL: z.string().url().default("http://localhost:5173"),
  LUMORA_SMTP_HOST: z.string().optional(),
  LUMORA_SMTP_PORT: z.preprocess(
    (value) => value === "" || value === undefined ? undefined : value,
    z.coerce.number().int().min(1).max(65535).optional(),
  ),
  LUMORA_SMTP_USER: z.string().optional(),
  LUMORA_SMTP_PASSWORD: z.string().optional(),
  LUMORA_SMTP_FROM: z.string().optional(),
});

export const config = envSchema.parse(process.env);
export const corsOrigins = config.LUMORA_CORS_ORIGINS
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
