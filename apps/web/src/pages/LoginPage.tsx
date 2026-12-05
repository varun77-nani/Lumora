import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { GoogleAuthProvider, signInWithPopup } from "firebase/auth";
import type { AuthUser } from "@lumora/shared-types";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import {
  completeSignIn,
  completeTwoFactorEnrollment,
  signIn,
  signInWithGoogle,
  type TwoFactorChallenge,
} from "../features/auth/authSlice";
import { LogoMark } from "../components/LogoMark";
import { ThemeToggle } from "../components/ThemeToggle";
import { apiRequest } from "../lib/api";
import { getFirebaseAuth, isFirebaseConfigured } from "../lib/firebase";
import type { ReactNode } from "react";

type LoginStep =
  | { mode: "credentials" }
  | { mode: "verify"; challengeToken: string }
  | { mode: "enroll"; challengeToken: string; secret: string; qrCodeDataUrl: string };

export function LoginPage() {
  const dispatch = useAppDispatch();
  const { user, error } = useAppSelector((state) => state.auth);
  const location = useLocation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<LoginStep>({ mode: "credentials" });
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState((location.state as { notice?: string } | null)?.notice ?? null);

  if (user) return <Navigate to={`/${user.role}`} replace />;

  async function finishSignIn(result: AuthUser | TwoFactorChallenge) {
    if ("twoFactorRequired" in result) {
      setStep({ mode: "verify", challengeToken: result.challengeToken });
      return;
    }
    if ("twoFactorSetupRequired" in result) {
      const setup = await apiRequest<{ secret: string; qrCodeDataUrl: string }>(
        "/auth/login/2fa/setup",
        {
          method: "POST",
          body: JSON.stringify({ challengeToken: result.challengeToken }),
        },
        false,
      );
      setStep({
        mode: "enroll",
        challengeToken: result.challengeToken,
        secret: setup.secret,
        qrCodeDataUrl: setup.qrCodeDataUrl,
      });
      return;
    }
    const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;
    navigate(from ?? `/${result.role}`, { replace: true });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setFormError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (step.mode === "verify") {
        const result = await dispatch(completeSignIn({
          challengeToken: step.challengeToken,
          code: String(form.get("code") ?? ""),
        }));
        if (completeSignIn.fulfilled.match(result)) {
          const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;
          navigate(from ?? `/${result.payload.role}`, { replace: true });
        }
        return;
      }

      if (step.mode === "enroll") {
        const result = await dispatch(completeTwoFactorEnrollment({
          challengeToken: step.challengeToken,
          code: String(form.get("code") ?? ""),
        }));
        if (completeTwoFactorEnrollment.fulfilled.match(result)) {
          const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;
          navigate(from ?? `/${result.payload.role}`, { replace: true });
        }
        return;
      }

      const result = await dispatch(signIn({
        email: String(form.get("email") ?? ""),
        password: String(form.get("password") ?? ""),
      }));
      if (signIn.fulfilled.match(result)) {
        await finishSignIn(result.payload);
      }
    } catch (submitError) {
      setFormError(submitError instanceof Error ? submitError.message : "Unable to sign in");
    } finally {
      setBusy(false);
    }
  }

  async function continueWithGoogle() {
    setFormError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (!isFirebaseConfigured()) {
        throw new Error("Google sign-in is not configured. Set the VITE_FIREBASE_* values in the root .env file.");
      }
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      const credential = await signInWithPopup(getFirebaseAuth(), provider);
      const result = await dispatch(signInWithGoogle(await credential.user.getIdToken()));
      if (signInWithGoogle.fulfilled.match(result)) {
        await finishSignIn(result.payload);
      } else {
        setFormError(String(result.payload ?? result.error.message ?? "Unable to sign in with Google"));
      }
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : "Unable to sign in with Google");
    } finally {
      setBusy(false);
    }
  }

  const isEnrollment = step.mode === "enroll";
  const isVerifying = step.mode === "verify";

  return (
    <AuthFrame
      title={isEnrollment ? "Set up Google Authenticator" : isVerifying ? "Verify your identity" : "Welcome back"}
      subtitle={isEnrollment
        ? "Scan the QR code with Google Authenticator, then enter its current 6-digit code."
        : isVerifying
          ? "Enter the current 6-digit code from Google Authenticator."
          : "Sign in to continue to Lumora."}
    >
      <form className="form" onSubmit={submit}>
        {notice && step.mode === "credentials" && <p className="success-message" role="status">{notice}</p>}
        {isEnrollment && (
          <div className="login-setup">
            <img className="totp-qr" src={step.qrCodeDataUrl} alt="Google Authenticator setup QR code" />
            <p className="form-note">Scan with Google Authenticator, or enter this setup key manually:</p>
            <code className="totp-secret">{step.secret}</code>
          </div>
        )}
        {step.mode !== "credentials" ? (
          <label>
            Google Authenticator code
            <input name="code" type="text" inputMode="numeric" autoComplete="one-time-code"
              pattern="[0-9]{6}" maxLength={6} required autoFocus />
          </label>
        ) : (
          <>
            <label>Email<input name="email" type="email" autoComplete="email" required /></label>
            <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
            <p className="form-note"><Link to="/forgot-password">Forgot password?</Link></p>
          </>
        )}
        {(formError ?? error) && <p className="error-message" role="alert">{formError ?? error}</p>}
        <button className="button button-primary" disabled={busy}>
          {busy ? "Please wait…" : isEnrollment ? "Verify and finish setup" : isVerifying ? "Verify and sign in" : "Sign in"}
        </button>
        {step.mode === "credentials" && (
          <>
            <div className="auth-divider"><span>or</span></div>
            <button
              className="button button-secondary"
              type="button"
              disabled={busy || !isFirebaseConfigured()}
              onClick={() => void continueWithGoogle()}
            >
              Continue with Google
            </button>
            {!isFirebaseConfigured() && (
              <p className="form-note">Configure the Firebase web app values in the root .env file to enable Google sign-in.</p>
            )}
          </>
        )}
        {step.mode !== "credentials"
          ? <button
            className="button button-quiet"
            type="button"
            disabled={busy}
            onClick={() => {
              setStep({ mode: "credentials" });
              setFormError(null);
            }}
          >
            Back to sign in
          </button>
          : <p className="form-note">New to Lumora? <Link to="/register">Create an account</Link></p>}
      </form>
    </AuthFrame>
  );
}

export function AuthFrame({ title, subtitle, children }: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <main className="auth-page">
      <div className="auth-layout">
        <aside className="auth-aside">
          <a className="brand" href="/">
            <LogoMark />
            <span>Lumora</span>
          </a>
          <div className="auth-aside-copy">
            <p className="eyebrow">YOUR INTERNSHIP WORKSPACE</p>
            <h2>Make every step of your journey count.</h2>
            <p>Bring opportunities, applications, and internship progress into one clear place.</p>
          </div>
          <ol className="auth-aside-steps">
            <li><span>01</span> Discover opportunities</li>
            <li><span>02</span> Keep applications moving</li>
            <li><span>03</span> Build experience with confidence</li>
          </ol>
        </aside>
        <section className="auth-card">
          <div className="auth-theme"><ThemeToggle /></div>
          <a className="brand auth-mobile-brand" href="/">
            <LogoMark />
            <span>Lumora</span>
          </a>
          <h1>{title}</h1>
          <p className="muted">{subtitle}</p>
          {children}
        </section>
      </div>
    </main>
  );
}
