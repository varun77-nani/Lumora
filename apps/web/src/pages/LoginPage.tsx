import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { completeSignIn, signIn } from "../features/auth/authSlice";
import type { ReactNode } from "react";

export function LoginPage() {
  const dispatch = useAppDispatch();
  const { user, error } = useAppSelector((state) => state.auth);
  const location = useLocation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);

  if (user) return <Navigate to={`/${user.role}`} replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    const result = challengeToken
      ? await dispatch(completeSignIn({
        challengeToken,
        code: String(form.get("code") ?? ""),
      }))
      : await dispatch(signIn({
        email: String(form.get("email") ?? ""),
        password: String(form.get("password") ?? ""),
      }));
    setBusy(false);
    if (signIn.fulfilled.match(result)) {
      if ("twoFactorRequired" in result.payload) {
        setChallengeToken(result.payload.challengeToken);
        return;
      }
      const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;
      navigate(from ?? `/${result.payload.role}`, { replace: true });
    }
    if (completeSignIn.fulfilled.match(result)) {
      const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;
      navigate(from ?? `/${result.payload.role}`, { replace: true });
    }
  }

  return (
    <AuthFrame
      title={challengeToken ? "Verify your identity" : "Welcome back"}
      subtitle={challengeToken
        ? "Enter the 6-digit code from your authenticator app."
        : "Sign in to continue to Lumora."}
    >
      <form className="form" onSubmit={submit}>
        {challengeToken ? (
          <label>
            Authentication code
            <input name="code" type="text" inputMode="numeric" autoComplete="one-time-code"
              pattern="[0-9]{6}" maxLength={6} required autoFocus />
          </label>
        ) : (
          <>
            <label>Email<input name="email" type="email" autoComplete="email" required /></label>
            <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
          </>
        )}
        {error && <p className="error-message" role="alert">{error}</p>}
        <button className="button button-primary" disabled={busy}>
          {busy ? "Please wait…" : challengeToken ? "Verify and sign in" : "Sign in"}
        </button>
        {challengeToken
          ? <button className="button button-quiet" type="button" onClick={() => setChallengeToken(null)}>Back to sign in</button>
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
            <span className="brand-mark">L</span>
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
          <a className="brand auth-mobile-brand" href="/">
            <span className="brand-mark">L</span>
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
