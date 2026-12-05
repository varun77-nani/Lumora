import { cert, getApps, initializeApp, type ServiceAccount } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { config } from "../../config/env.js";
import { AppError } from "../../utils/AppError.js";

const serviceAccountSchema = z.object({
  project_id: z.string().min(1),
  private_key: z.string().min(1),
  client_email: z.string().email(),
});

let authInstance: Auth | undefined;

export function getFirebaseAdminAuth(): Auth {
  if (authInstance) return authInstance;

  if (!config.FIREBASE_PROJECT_ID) {
    throw new AppError(503, "Firebase Authentication is not configured on the server");
  }

  let credentials: unknown;

  if (config.FIREBASE_SERVICE_ACCOUNT_JSON) {
    try {
      credentials = JSON.parse(config.FIREBASE_SERVICE_ACCOUNT_JSON);
    } catch {
      throw new AppError(500, "Firebase service-account JSON is invalid");
    }
  } else {
    try {
      const serviceAccountPath = fileURLToPath(
        new URL("../../../secrets/firebase-service-account.json", import.meta.url),
      );
      credentials = JSON.parse(readFileSync(serviceAccountPath, "utf8"));
    } catch {
      throw new AppError(500, "Firebase service-account file could not be loaded");
    }
  }

  const parsed = serviceAccountSchema.safeParse(credentials);

  if (!parsed.success || parsed.data.project_id !== config.FIREBASE_PROJECT_ID) {
    throw new AppError(500, "Firebase service-account configuration is invalid");
  }

  const account: ServiceAccount = {
    projectId: parsed.data.project_id,
    clientEmail: parsed.data.client_email,
    privateKey: parsed.data.private_key,
  };

  const app =
    getApps().find(({ name }) => name === "lumora-auth") ??
    initializeApp(
      {
        credential: cert(account),
        projectId: config.FIREBASE_PROJECT_ID,
      },
      "lumora-auth",
    );

  authInstance = getAuth(app);

  return authInstance;
}