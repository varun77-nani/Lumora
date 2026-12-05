
import { getApps, initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  type Auth,
} from "firebase/auth";

let authInstance: Auth | undefined;

export function isFirebaseConfigured(): boolean {
  return Boolean(
    import.meta.env.VITE_FIREBASE_API_KEY &&
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN &&
    import.meta.env.VITE_FIREBASE_PROJECT_ID &&
    import.meta.env.VITE_FIREBASE_APP_ID
  );
}

export function getFirebaseAuth(): Auth {
  if (authInstance) return authInstance;

  const config = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  };

  if (!isFirebaseConfigured()) {
    throw new Error(
      "Firebase sign-in is not configured. Set the VITE_FIREBASE_* values in the root .env file."
    );
  }

  const app =
    getApps().find(({ name }) => name === "lumora-web") ??
    initializeApp(config, "lumora-web");

  authInstance = getAuth(app);

  return authInstance;
}

// Google Sign-In provider
export const googleProvider = new GoogleAuthProvider();

// Request Google's account selection screen
googleProvider.setCustomParameters({
  prompt: "select_account",
});
