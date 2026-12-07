import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { AuthFrame } from "./LoginPage";
import { PasswordInput } from "../components/PasswordInput";

export function ForgotPasswordPage() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "");
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ message: string }>("/auth/forgot-password", {
        method: "POST", body: JSON.stringify({ email }),
      }, false);
      setMessage(result.message);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to request a reset");
    } finally {
      setBusy(false);
    }
  }

  return <AuthFrame title="Reset your password" subtitle="Enter your account email to request a reset link.">
    <form className="form" onSubmit={submit}>
      {message && <p className="success-message" role="status">{message}</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
      <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
      <button className="button button-primary" disabled={busy}>{busy ? "Please wait…" : "Send reset link"}</button>
      <p className="form-note"><Link to="/login">Back to sign in</Link></p>
    </form>
  </AuthFrame>;
}

export function ResetPasswordPage() {
  const [token] = useState(() => {
    const value = window.location.hash.slice(1);
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    return value;
  });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (password !== form.get("confirm")) {
      setError("Passwords do not match");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await apiRequest("/auth/reset-password", {
        method: "POST", body: JSON.stringify({ token, password }),
      }, false);
      setDone(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to reset password");
    } finally {
      setBusy(false);
    }
  }

  const validToken = /^[a-f0-9]{64}$/.test(token);
  return <AuthFrame title="Choose a new password" subtitle="Google Authenticator is still required when you sign in.">
    {done ? <div className="form">
      <p className="success-message" role="status">Password reset. Sign in with your new password and Google Authenticator.</p>
      <Link to="/login">Back to sign in</Link>
    </div> : <form className="form" onSubmit={submit}>
      {!validToken && <p className="error-message" role="alert">This reset link is invalid. Request a new link.</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
      <label>New password<PasswordInput aria-label="New password" name="password" autoComplete="new-password" minLength={6} maxLength={128} required /></label>
      <label>Confirm password<PasswordInput aria-label="Confirm password" name="confirm" autoComplete="new-password" minLength={6} maxLength={128} required /></label>
      <button className="button button-primary" disabled={busy || !validToken}>{busy ? "Please wait…" : "Reset password"}</button>
      <p className="form-note"><Link to="/forgot-password">Request another link</Link> · <Link to="/login">Back to sign in</Link></p>
    </form>}
  </AuthFrame>;
}
