import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { registerAccount } from "../features/auth/authSlice";
import { AuthFrame } from "./LoginPage";

export function RegisterPage() {
  const dispatch = useAppDispatch();
  const { user, error } = useAppSelector((state) => state.auth);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={`/${user.role}`} replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    const result = await dispatch(registerAccount({
      name: String(form.get("name") ?? ""),
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
      role: String(form.get("role") ?? "student") as "student" | "company" | "mentor",
    }));
    setBusy(false);
    if (registerAccount.fulfilled.match(result)) navigate(`/${result.payload.role}`);
  }

  return (
    <AuthFrame title="Create your account" subtitle="Join students, companies, and mentors on Lumora.">
      <form className="form" onSubmit={submit}>
        <label>Full name<input name="name" autoComplete="name" minLength={2} maxLength={120} required /></label>
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password
          <input
            name="password"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            minLength={6}
            maxLength={128}
            pattern="[0-9]{6,}"
            title="Enter at least six digits"
            required
          />
        </label>
        <label>Account type
          <select name="role" defaultValue="student">
            <option value="student">Student</option>
            <option value="company">Company</option>
            <option value="mentor">Mentor</option>
          </select>
        </label>
        <p className="form-note">Student access starts immediately. Mentor and company access require administrator approval.</p>
        {error && <p className="error-message" role="alert">{error}</p>}
        <button className="button button-primary" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
        <p className="form-note">Already registered? <Link to="/login">Sign in</Link></p>
      </form>
    </AuthFrame>
  );
}
