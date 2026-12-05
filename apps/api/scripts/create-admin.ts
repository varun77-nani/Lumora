import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { existsSync } from "node:fs";
import { config as loadEnv } from "dotenv";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { User } from "../src/modules/users/model.js";

const rootEnvPath = fileURLToPath(new URL("../../../.env", import.meta.url));
const apiEnvPath = fileURLToPath(new URL("../.env", import.meta.url));
loadEnv({ path: existsSync(rootEnvPath) ? rootEnvPath : apiEnvPath });

const credentialsSchema = z.object({
  LUMORA_MONGO_URI: z.string().min(1),
  LUMORA_ADMIN_NAME: z.string().trim().min(2).max(120),
  LUMORA_ADMIN_EMAIL: z.string().email(),
  LUMORA_ADMIN_PASSWORD: z
    .string()
    .min(6, "LUMORA_ADMIN_PASSWORD must be at least six characters")
    .max(128),
});

async function createAdmin() {
  const credentials = credentialsSchema.parse(process.env);
  await mongoose.connect(credentials.LUMORA_MONGO_URI);
  const email = credentials.LUMORA_ADMIN_EMAIL.toLowerCase();
  if (await User.exists({ email })) {
    throw new Error("An account already exists for that email address.");
  }
  await User.create({
    name: credentials.LUMORA_ADMIN_NAME,
    email,
    passwordHash: await bcrypt.hash(credentials.LUMORA_ADMIN_PASSWORD, 12),
    role: "admin",
    isVerified: true,
    status: "active",
  });
  console.info(`Administrator account created for ${email}.`);
}

createAdmin()
  .catch((error: unknown) => {
    console.error("Could not create administrator account:", error);
    process.exitCode = 1;
  })
  .finally(async () => mongoose.disconnect());
