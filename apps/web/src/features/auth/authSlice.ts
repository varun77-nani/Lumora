import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import type { AuthUser, Role } from "@lumora/shared-types";
import { ApiError, apiRequest, setAccessToken } from "../../lib/api";

type NewAccountRole = Exclude<Role, "admin">;
interface Credentials { email: string; password: string }
interface Registration extends Credentials { name: string; role: NewAccountRole; termsVersion: string }
export type TwoFactorChallenge =
  | { twoFactorRequired: true; challengeToken: string }
  | { twoFactorSetupRequired: true; challengeToken: string };
export type GoogleTermsRequired = { termsAcceptanceRequired: true };
interface AuthState {
  user: AuthUser | null;
  status: "loading" | "ready" | "error";
  error: string | null;
}

const initialState: AuthState = {
  user: null,
  status: "loading",
  error: null,
};

export const loadSession = createAsyncThunk("auth/loadSession", async () => {
  try {
    return await apiRequest<AuthUser>("/auth/me");
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
});

export const signIn = createAsyncThunk(
  "auth/signIn",
  async (credentials: Credentials, { rejectWithValue }) => {
    try {
      const result = await apiRequest<{
        user?: AuthUser;
        accessToken?: string;
        twoFactorRequired?: true;
        twoFactorSetupRequired?: true;
        challengeToken?: string;
      }>("/auth/login", {
        method: "POST",
        body: JSON.stringify(credentials),
      });
      if (result.twoFactorRequired && result.challengeToken) {
        setAccessToken(null);
        return { twoFactorRequired: true, challengeToken: result.challengeToken } satisfies TwoFactorChallenge;
      }
      if (result.twoFactorSetupRequired && result.challengeToken) {
        setAccessToken(null);
        return { twoFactorSetupRequired: true, challengeToken: result.challengeToken } satisfies TwoFactorChallenge;
      }
      if (!result.user || !result.accessToken) {
        throw new Error("The server returned an invalid login response");
      }
      setAccessToken(result.accessToken);
      return result.user;
    } catch (error) {
      return rejectWithValue(error instanceof Error ? error.message : "Unable to sign in");
    }
  },
);

export const signInWithGoogle = createAsyncThunk(
  "auth/signInWithGoogle",
  async ({ idToken, termsVersion }: { idToken: string; termsVersion?: string }, { rejectWithValue }) => {
    try {
      const result = await apiRequest<{
        user?: AuthUser;
        accessToken?: string;
        twoFactorRequired?: true;
        twoFactorSetupRequired?: true;
        challengeToken?: string;
        termsAcceptanceRequired?: true;
      }>("/auth/google", {
        method: "POST",
        body: JSON.stringify({ idToken, termsVersion }),
      });
      if (result.termsAcceptanceRequired) {
        return { termsAcceptanceRequired: true } satisfies GoogleTermsRequired;
      }
      if (result.twoFactorRequired && result.challengeToken) {
        setAccessToken(null);
        return { twoFactorRequired: true, challengeToken: result.challengeToken } satisfies TwoFactorChallenge;
      }
      if (result.twoFactorSetupRequired && result.challengeToken) {
        setAccessToken(null);
        return { twoFactorSetupRequired: true, challengeToken: result.challengeToken } satisfies TwoFactorChallenge;
      }
      if (!result.user || !result.accessToken) {
        throw new Error("The server returned an invalid Google sign-in response");
      }
      setAccessToken(result.accessToken);
      return result.user;
    } catch (error) {
      return rejectWithValue(error instanceof Error ? error.message : "Unable to sign in with Google");
    }
  },
);

export const completeSignIn = createAsyncThunk(
  "auth/completeSignIn",
  async (challenge: { challengeToken: string; code: string }, { rejectWithValue }) => {
    try {
      const result = await apiRequest<{ user: AuthUser; accessToken: string }>("/auth/login/2fa", {
        method: "POST",
        body: JSON.stringify(challenge),
      });
      setAccessToken(result.accessToken);
      return result.user;
    } catch (error) {
      return rejectWithValue(error instanceof Error ? error.message : "Unable to verify authentication code");
    }
  },
);

export const completeTwoFactorEnrollment = createAsyncThunk(
  "auth/completeTwoFactorEnrollment",
  async (challenge: { challengeToken: string; code: string }, { rejectWithValue }) => {
    try {
      const result = await apiRequest<{ user: AuthUser; accessToken: string }>("/auth/login/2fa/setup/complete", {
        method: "POST",
        body: JSON.stringify(challenge),
      });
      setAccessToken(result.accessToken);
      return result.user;
    } catch (error) {
      return rejectWithValue(error instanceof Error ? error.message : "Unable to complete authenticator setup");
    }
  },
);

export const registerAccount = createAsyncThunk(
  "auth/register",
  async (account: Registration, { rejectWithValue }) => {
    try {
      const result = await apiRequest<{ created: true }>("/auth/register", {
        method: "POST",
        body: JSON.stringify(account),
      });
      setAccessToken(null);
      return result.created;
    } catch (error) {
      return rejectWithValue(error instanceof Error ? error.message : "Unable to create account");
    }
  },
);

export const switchActiveRole = createAsyncThunk(
  "auth/switchRole",
  async (role: Role, { rejectWithValue }) => {
    try {
      const result = await apiRequest<{ user: AuthUser; accessToken: string }>("/auth/switch-role", {
        method: "POST",
        body: JSON.stringify({ role }),
      });
      setAccessToken(result.accessToken);
      return result.user;
    } catch (error) {
      return rejectWithValue(error instanceof Error ? error.message : "Unable to switch role");
    }
  },
);

export const signOut = createAsyncThunk("auth/signOut", async () => {
  try {
    await apiRequest<void>("/auth/logout", { method: "POST" });
  } finally {
    setAccessToken(null);
  }
});

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    clearAuthError(state) { state.error = null; },
  },
  extraReducers(builder) {
    builder
      .addCase(loadSession.pending, (state) => {
        state.status = "loading";
        state.error = null;
      })
      .addCase(loadSession.fulfilled, (state, action) => {
        state.user = action.payload;
        state.status = "ready";
      })
      .addCase(loadSession.rejected, (state, action) => {
        state.user = null;
        state.status = "error";
        state.error = action.error.message ?? "Could not verify your session.";
      })
      .addCase(signIn.pending, (state) => { state.error = null; })
      .addCase(signIn.fulfilled, (state, action) => {
        if ("twoFactorRequired" in action.payload || "twoFactorSetupRequired" in action.payload) {
          state.user = null;
        } else {
          state.user = action.payload;
        }
      })
      .addCase(signIn.rejected, (state, action) => {
        state.error = String(action.payload ?? action.error.message ?? "Unable to sign in");
      })
      .addCase(signInWithGoogle.pending, (state) => { state.error = null; })
      .addCase(signInWithGoogle.fulfilled, (state, action) => {
        if ("twoFactorRequired" in action.payload || "twoFactorSetupRequired" in action.payload || "termsAcceptanceRequired" in action.payload) {
          state.user = null;
        } else {
          state.user = action.payload;
        }
      })
      .addCase(signInWithGoogle.rejected, (state, action) => {
        state.error = String(action.payload ?? action.error.message ?? "Unable to sign in with Google");
      })
      .addCase(completeSignIn.pending, (state) => { state.error = null; })
      .addCase(completeSignIn.fulfilled, (state, action) => { state.user = action.payload; })
      .addCase(completeSignIn.rejected, (state, action) => {
        state.error = String(action.payload ?? action.error.message ?? "Unable to verify authentication code");
      })
      .addCase(completeTwoFactorEnrollment.pending, (state) => { state.error = null; })
      .addCase(completeTwoFactorEnrollment.fulfilled, (state, action) => { state.user = action.payload; })
      .addCase(completeTwoFactorEnrollment.rejected, (state, action) => {
        state.error = String(action.payload ?? action.error.message ?? "Unable to complete authenticator setup");
      })
      .addCase(registerAccount.pending, (state) => { state.error = null; })
      .addCase(registerAccount.fulfilled, (state) => { state.user = null; })
      .addCase(registerAccount.rejected, (state, action) => {
        state.error = String(action.payload ?? action.error.message ?? "Unable to register");
      })
      .addCase(switchActiveRole.pending, (state) => { state.error = null; })
      .addCase(switchActiveRole.fulfilled, (state, action) => { state.user = action.payload; })
      .addCase(switchActiveRole.rejected, (state, action) => {
        state.error = String(action.payload ?? action.error.message ?? "Unable to switch role");
      })
      .addCase(signOut.fulfilled, (state) => { state.user = null; state.error = null; })
      .addCase(signOut.rejected, (state, action) => {
        state.user = null;
        state.error = action.error.message ?? "Unable to sign out";
      });
  },
});

export const { clearAuthError } = authSlice.actions;
export const selectAuth = (state: { auth: AuthState }) => state.auth;
export default authSlice.reducer;
