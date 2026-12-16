import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { GoogleAuthProvider, signInWithPopup } from "firebase/auth";
import { CURRENT_TERMS_VERSION, type AuthUser } from "@lumora/shared-types";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import {
  completeSignIn,
  completeTwoFactorEnrollment,
  clearAuthError,
  registerAccount,
  signIn,
  signInWithGoogle,
  type TwoFactorChallenge,
} from "../features/auth/authSlice";
import { LogoMark } from "../components/LogoMark";
import { ThemeToggle } from "../components/ThemeToggle";
import { PasswordInput } from "../components/PasswordInput";
import { apiRequest } from "../lib/api";
import { getFirebaseAuth, isFirebaseConfigured } from "../lib/firebase";
import type { ReactNode } from "react";

type LoginStep =
  | { mode: "credentials" }
  | { mode: "verify"; challengeToken: string }
  | { mode: "enroll"; challengeToken: string; secret: string; qrCodeDataUrl: string };

export function LoginPage({ signup = false }: { signup?: boolean }) {
  const dispatch = useAppDispatch();
  const { user, error } = useAppSelector((state) => state.auth);
  const location = useLocation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<LoginStep>({ mode: "credentials" });
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState((location.state as { notice?: string } | null)?.notice ?? null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [pendingGoogleToken, setPendingGoogleToken] = useState<string | null>(null);
  const [signupRole, setSignupRole] = useState<"student" | "company" | "mentor">("student");

  useEffect(() => {
    dispatch(clearAuthError());
    setFormError(null);
  }, [dispatch, signup]);

  useEffect(() => {
    if (!signup) return;
    const role = new URLSearchParams(location.search).get("role");
    if (role === "company" || role === "mentor" || role === "student") setSignupRole(role);
  }, [location.search, signup]);

  if (user) return <Navigate to={`/${user.role}`} replace />;

  async function finishSignIn(result: AuthUser | TwoFactorChallenge) {
    if ("twoFactorRequired" in result) {
      setStep({ mode: "verify", challengeToken: result.challengeToken });
      return;
    }
    if ("twoFactorSetupRequired" in result) {
      const setup = await apiRequest<{ secret: string; qrCodeDataUrl: string }>(
        "/auth/login/2fa/setup",
        { method: "POST", body: JSON.stringify({ challengeToken: result.challengeToken }) },
        false,
      );
      setStep({ mode: "enroll", challengeToken: result.challengeToken, ...setup });
      return;
    }
    navigate(getReturnLocation(result.role), { replace: true });
  }

  function getReturnLocation(role: AuthUser["role"]): string {
    const from = (location.state as {
      from?: { pathname?: string; search?: string; hash?: string };
    } | null)?.from;
    return from?.pathname
      ? `${from.pathname}${from.search ?? ""}${from.hash ?? ""}`
      : `/${role}`;
  }

  function requireTerms(): boolean {
    if (termsAccepted) return true;
    window.alert("Please accept the Terms and Conditions to create an account.");
    return false;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (signup && step.mode === "credentials" && !requireTerms()) return;
    const form = new FormData(event.currentTarget);
    setFormError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (step.mode === "credentials") {
        const email = String(form.get("email") ?? "").trim();
        const password = String(form.get("password") ?? "");
        if (signup) {
          if (password !== String(form.get("confirmPassword") ?? "")) {
            setFormError("Passwords do not match.");
            return;
          }
          const roleValue = form.get("role");
          const role = roleValue === "company" || roleValue === "mentor" ? roleValue : "student";
          await dispatch(registerAccount({
            name: String(form.get("name") ?? "").trim(), email, password, role, termsVersion: CURRENT_TERMS_VERSION,
          })).unwrap();
          navigate("/login", {
            replace: true,
            state: { notice: "Account created. Sign in with your email and password." },
          });
          return;
        }
        const result = await dispatch(signIn({ email, password })).unwrap();
        await finishSignIn(result);
        return;
      }
      if (step.mode === "verify") {
        const result = await dispatch(completeSignIn({
          challengeToken: step.challengeToken,
          code: String(form.get("code") ?? ""),
        }));
        if (completeSignIn.fulfilled.match(result)) {
          navigate(getReturnLocation(result.payload.role), { replace: true });
        }
        return;
      }

      const result = await dispatch(completeTwoFactorEnrollment({
        challengeToken: step.challengeToken,
        code: String(form.get("code") ?? ""),
      }));
      if (completeTwoFactorEnrollment.fulfilled.match(result)) {
        navigate(getReturnLocation(result.payload.role), { replace: true });
      }
    } catch (submitError) {
      setFormError(typeof submitError === "string" ? submitError : submitError instanceof Error ? submitError.message : "Unable to sign in");
    } finally {
      setBusy(false);
    }
  }

  async function continueWithGoogle() {
    if ((signup || pendingGoogleToken) && !requireTerms()) return;
    setFormError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (!isFirebaseConfigured()) {
        throw new Error("Google sign-in is not configured. Set the VITE_FIREBASE_* values in the root .env file.");
      }
      let idToken = pendingGoogleToken;
      if (!idToken) {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });
        const credential = await signInWithPopup(getFirebaseAuth(), provider);
        idToken = await credential.user.getIdToken();
      }
      const result = await dispatch(signInWithGoogle({
        idToken,
        termsVersion: termsAccepted ? CURRENT_TERMS_VERSION : undefined,
      }));
      if (signInWithGoogle.fulfilled.match(result)) {
        if ("termsAcceptanceRequired" in result.payload) {
          setPendingGoogleToken(idToken);
          window.alert("Please accept the Terms and Conditions to create an account.");
          return;
        }
        setPendingGoogleToken(null);
        await finishSignIn(result.payload);
      } else {
        setPendingGoogleToken(null);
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
      title={isEnrollment ? "Set up Google Authenticator" : isVerifying ? "Verify your identity" : signup ? "Create your account" : "Welcome back"}
      subtitle={isEnrollment
        ? "Scan the QR code with Google Authenticator, then enter its current 6-digit code."
        : isVerifying
          ? "Enter the current 6-digit code from Google Authenticator."
          : signup ? "Create your account, then complete your profile." : "Sign in to continue to Lumora."}
    >
      <form className="form" onSubmit={submit}>
        {notice && step.mode === "credentials" && <p className="success-message" role="status">{notice}</p>}
        {step.mode === "credentials" && (
          <>
            {signup && <label>Full name
              <input name="name" autoComplete="name" minLength={2} maxLength={120} required />
            </label>}
            <label>Email
              <input name="email" type="email" autoComplete="email" placeholder="you@example.com" maxLength={254} required />
            </label>
            <label>Password
              <PasswordInput name="password" autoComplete={signup ? "new-password" : "current-password"}
                minLength={signup ? 6 : 1} maxLength={128} required />
            </label>
            {signup && <>
              <label>Confirm password
                <PasswordInput name="confirmPassword" autoComplete="new-password" minLength={6} maxLength={128} required />
              </label>
              <fieldset className="auth-role-picker">
                <legend>Role</legend>
                <label><input type="radio" name="role" value="student" checked={signupRole === "student"} onChange={() => setSignupRole("student")} /><span>Student</span></label>
                <label><input type="radio" name="role" value="company" checked={signupRole === "company"} onChange={() => setSignupRole("company")} /><span>Company</span></label>
                <label><input type="radio" name="role" value="mentor" checked={signupRole === "mentor"} onChange={() => setSignupRole("mentor")} /><span>Mentor</span></label>
              </fieldset>
              <p className="form-note">Passwords must be at least six characters. Company and mentor access requires approval.</p>
            </>}
            {!signup && <Link className="auth-forgot-link" to="/forgot-password">Forgot password?</Link>}
          </>
        )}
        {isEnrollment && (
          <div className="login-setup">
            <img className="totp-qr" src={step.qrCodeDataUrl} alt="Google Authenticator setup QR code" />
            <p className="form-note">Scan with Google Authenticator, or enter this setup key manually:</p>
            <code className="totp-secret">{step.secret}</code>
          </div>
        )}
        {step.mode !== "credentials" && (
          <label>
            Google Authenticator code
            <input name="code" type="text" inputMode="numeric" autoComplete="one-time-code"
              pattern="[0-9]{6}" maxLength={6} required autoFocus />
          </label>
        )}
        {step.mode === "credentials" && (signup || pendingGoogleToken) && (
          <label className="terms-acceptance">
            <input type="checkbox" aria-required="true" checked={termsAccepted} onChange={(event) => setTermsAccepted(event.target.checked)} />
            <span>I agree to the <Link to="/terms" target="_blank" rel="noopener noreferrer">Terms and Conditions</Link> and <Link to="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</Link>.</span>
          </label>
        )}
        {(formError ?? error) && <p className="error-message" role="alert">{formError ?? error}</p>}
        {step.mode === "credentials" && (
          <>
            <button className="button button-primary" type="submit" disabled={busy}
              onClick={(event) => { if (signup && !termsAccepted) { event.preventDefault(); requireTerms(); } }}>
              {busy ? "Please wait…" : signup ? "Create account" : "Sign in"}
            </button>
            <div className="auth-divider">or</div>
            <button
              className="button button-secondary"
              type="button"
              disabled={busy || !isFirebaseConfigured()}
              onClick={() => void continueWithGoogle()}
            >
              {!busy && <span className="auth-google-mark" aria-hidden="true">G</span>}
              {busy ? "Please wait…" : "Continue with Google"}
            </button>
            {!isFirebaseConfigured() && (
              <p className="form-note">Configure the Firebase web app values in the root .env file to enable Google sign-in.</p>
            )}
          </>
        )}
        {step.mode !== "credentials" && (
          <button className="button button-primary" disabled={busy}>
            {busy ? "Please wait…" : isEnrollment ? "Verify and finish setup" : "Verify and sign in"}
          </button>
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
          : null}
      </form>
      {step.mode === "credentials" && (
        <div className="auth-public-links">
          <p className="muted auth-policy-links">Read our <Link to="/terms">Terms and Conditions</Link> and <Link to="/privacy">Privacy Policy</Link>.</p>
        </div>
      )}
      {step.mode === "credentials" && (
        <div className="auth-account-footer">
          <p>{signup ? "Already have an account? " : "New to Lumora? "}
            <Link to={signup ? "/login" : "/signup"}>{signup ? "Sign in" : "Create an account"}</Link>
          </p>
          <Link className="auth-back-home" to="/"><span aria-hidden="true">←</span> Back to Home</Link>
        </div>
      )}
    </AuthFrame>
  );
}

export function AuthFrame({ title, subtitle, children }: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  const isSignup = title === "Create your account";
  return (
    <div className="public-site">
      <main className="auth-page">
        <div className={`auth-layout${isSignup ? " auth-layout-signup" : ""}`}>
          <aside className="auth-aside" style={{ backgroundImage: "url('/lumora-student-workspace.jpg')" }}>
            <a className="brand auth-aside-brand" href="/">
              <LogoMark />
              <span>Lumora</span>
            </a>
            <div className="auth-aside-card">
              <strong>{isSignup ? "Start your internship journey." : "Your internship workspace."}</strong>
              <p>{isSignup ? "Create an account to discover opportunities and stay on track." : "Manage applications, tasks and mentor feedback in one place."}</p>
            </div>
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
    </div>
  );
}
