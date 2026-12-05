import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GoogleAuthProvider, signInWithPopup } from "firebase/auth";
import { useAppSelector } from "../app/hooks";
import { apiRequest, setAccessToken } from "../lib/api";
import { getFirebaseAuth, isFirebaseConfigured } from "../lib/firebase";

type IdentityMethod = "password" | "google";
type IdentityVerification = { password: string } | { idToken: string };
interface Enrollment {
  secret: string;
  qrCodeDataUrl: string;
  expiresAt: string;
}

export function SecurityPage() {
  const { user } = useAppSelector((state) => state.auth);
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"idle" | "enable" | "disable">("idle");
  const [identityMethod, setIdentityMethod] = useState<IdentityMethod>("password");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const status = useQuery({
    queryKey: ["two-factor-status", user?.id],
    queryFn: () => apiRequest<{ enabled: boolean }>("/auth/2fa"),
    enabled: Boolean(user),
  });

  async function getIdentityVerification(): Promise<IdentityVerification> {
    if (identityMethod === "password") {
      if (!password) throw new Error("Enter your current password to continue.");
      return { password };
    }
    if (!isFirebaseConfigured()) {
      throw new Error("Google identity verification is not configured for this application.");
    }

    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const credential = await signInWithPopup(getFirebaseAuth(), provider);
    return { idToken: await credential.user.getIdToken(true) };
  }

  function cancelChange() {
    setMode("idle");
    setEnrollment(null);
    setIdentityMethod("password");
    setPassword("");
    setCode("");
    setError(null);
  }

  async function beginEnrollment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const identity = await getIdentityVerification();
      const result = await apiRequest<Enrollment>("/auth/2fa/setup", {
        method: "POST",
        body: JSON.stringify(identity),
      });
      setEnrollment(result);
      setPassword("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start authenticator setup.");
    } finally {
      setBusy(false);
    }
  }

  async function completeEnrollment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest<{ enabled: true; accessToken: string }>(
        "/auth/2fa/setup/complete",
        { method: "POST", body: JSON.stringify({ code }) },
      );
      setAccessToken(result.accessToken);
      await queryClient.invalidateQueries({ queryKey: ["two-factor-status", user?.id] });
      setEnrollment(null);
      setMode("idle");
      setCode("");
      setSuccess("Two-factor authentication is enabled.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not verify the authenticator code.");
    } finally {
      setBusy(false);
    }
  }

  async function disableTwoFactor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!window.confirm("Disable two-factor authentication? Future sign-ins will no longer require an authenticator code.")) {
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const identity = await getIdentityVerification();
      const result = await apiRequest<{ enabled: false; accessToken: string }>("/auth/2fa/disable", {
        method: "POST",
        body: JSON.stringify({ ...identity, code }),
      });
      setAccessToken(result.accessToken);
      await queryClient.invalidateQueries({ queryKey: ["two-factor-status", user?.id] });
      setMode("idle");
      setPassword("");
      setCode("");
      setSuccess("Two-factor authentication is disabled.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not disable two-factor authentication.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="page-section">
      <p className="eyebrow">ACCOUNT</p>
      <h1>Security</h1>
      <p className="muted">Manage the extra sign-in protection for your Lumora account.</p>
      {status.isLoading && <p>Loading security settings…</p>}
      {status.isError && (
        <p className="error-message" role="alert">
          Could not load security settings. <button className="button button-quiet" onClick={() => void status.refetch()}>Try again</button>
        </p>
      )}
      {success && <p className="success-message" role="status">{success}</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
      {status.data && (
        <article className="surface-card security-card">
          <span className={`status-badge ${status.data.enabled ? "success" : "warning"}`}>
            {status.data.enabled ? "Enabled" : "Disabled"}
          </span>
          <h2>Two-Factor Authentication</h2>
          <p className="muted">
            {status.data.enabled
              ? "Sign-ins require your password or Google account and a current Google Authenticator code."
              : "Add Google Authenticator as a second step at sign-in. You can continue signing in normally while it is disabled."}
          </p>

          {!status.data.enabled && mode === "idle" && (
            <button
              className="button button-primary"
              onClick={() => {
                setMode("enable");
                setError(null);
                setSuccess(null);
              }}
            >
              Enable 2FA
            </button>
          )}

          {status.data.enabled && mode === "idle" && (
            <button
              className="button button-secondary"
              onClick={() => {
                setMode("disable");
                setError(null);
                setSuccess(null);
              }}
            >
              Disable 2FA
            </button>
          )}

          {mode === "enable" && !enrollment && (
            <form className="form security-form" onSubmit={(event) => void beginEnrollment(event)}>
              <label>
                Verify your identity with
                <select
                  value={identityMethod}
                  onChange={(event) => {
                    setIdentityMethod(event.target.value === "google" ? "google" : "password");
                    setPassword("");
                  }}
                >
                  <option value="password">Current password</option>
                  <option value="google" disabled={!isFirebaseConfigured()}>Google sign-in</option>
                </select>
              </label>
              {identityMethod === "password"
                ? <label>Current password<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
                : <p className="form-note">You’ll verify with the Google account linked to this Lumora profile.</p>}
              <div className="button-row">
                <button className="button button-primary" disabled={busy}>{busy ? "Verifying…" : "Continue to setup"}</button>
                <button className="button button-quiet" type="button" disabled={busy} onClick={cancelChange}>Cancel</button>
              </div>
            </form>
          )}

          {mode === "enable" && enrollment && (
            <form className="form security-form" onSubmit={(event) => void completeEnrollment(event)}>
              <div className="two-factor-enrollment">
                <p className="form-note">Scan this code in Google Authenticator. Setup expires at {new Date(enrollment.expiresAt).toLocaleTimeString()}.</p>
                <img className="totp-qr" src={enrollment.qrCodeDataUrl} alt="Google Authenticator setup QR code" />
                <p className="form-note">Or enter this setup key manually:</p>
                <code className="totp-secret">{enrollment.secret}</code>
              </div>
              <label>
                Google Authenticator code
                <input name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value)} required />
              </label>
              <div className="button-row">
                <button className="button button-primary" disabled={busy}>{busy ? "Verifying…" : "Verify and enable 2FA"}</button>
                <button className="button button-quiet" type="button" disabled={busy} onClick={cancelChange}>Cancel</button>
              </div>
            </form>
          )}

          {status.data.enabled && mode === "disable" && (
            <form className="form security-form" onSubmit={(event) => void disableTwoFactor(event)}>
              <label>
                Verify your identity with
                <select
                  value={identityMethod}
                  onChange={(event) => {
                    setIdentityMethod(event.target.value === "google" ? "google" : "password");
                    setPassword("");
                  }}
                >
                  <option value="password">Current password</option>
                  <option value="google" disabled={!isFirebaseConfigured()}>Google sign-in</option>
                </select>
              </label>
              {identityMethod === "password"
                ? <label>Current password<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
                : <p className="form-note">You’ll verify with the Google account linked to this Lumora profile.</p>}
              <label>
                Current Google Authenticator code
                <input name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value)} required />
              </label>
              <p className="form-note">Use a fresh code that has not already been submitted.</p>
              <div className="button-row">
                <button className="button button-secondary" disabled={busy}>{busy ? "Verifying…" : "Confirm and disable 2FA"}</button>
                <button className="button button-quiet" type="button" disabled={busy} onClick={cancelChange}>Cancel</button>
              </div>
            </form>
          )}
        </article>
      )}
    </section>
  );
}
