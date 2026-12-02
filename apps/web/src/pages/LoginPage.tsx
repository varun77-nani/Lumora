import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { signIn } from "../features/auth/authSlice";
import type { ReactNode } from "react";

export function LoginPage() {
  const dispatch = useAppDispatch();
  const { user, error } = useAppSelector((state) => state.auth);
  const location = useLocation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={`/${user.role}`} replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    const result = await dispatch(signIn({
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
    }));
    setBusy(false);
    if (signIn.fulfilled.match(result)) {
      const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;
      navigate(from ?? `/${result.payload.role}`, { replace: true });
    }
  }

  return (
    <AuthFrame title="Welcome back" subtitle="Sign in to continue to Lumora.">
      <form className="form" onSubmit={submit}>
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p className="error-message" role="alert">{error}</p>}
        <button className="button button-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <p className="form-note">New to Lumora? <Link to="/register">Create an account</Link></p>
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
      <section className="auth-card">
        <a className="brand" href="/"><span className="brand-mark">L</span>Lumora</a>
        <h1>{title}</h1>
        <p className="muted">{subtitle}</p>
        {children}
      </section>
    </main>
  );
}
