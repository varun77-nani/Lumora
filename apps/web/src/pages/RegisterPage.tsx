import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../app/hooks";
import { registerAccount } from "../features/auth/authSlice";
import { AuthFrame } from "./LoginPage";
import { PasswordInput } from "../components/PasswordInput";

export function RegisterPage() {
  const dispatch = useAppDispatch();
  const { user, error } = useAppSelector((state) => state.auth);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");

  if (user) return <Navigate to={`/${user.role}`} replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.length < 6) {
      setPasswordError("Password must be at least six characters");
      event.currentTarget.querySelector<HTMLInputElement>("[name='password']")?.focus();
      return;
    }
    setPasswordError("");
    if (!event.currentTarget.reportValidity()) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    const result = await dispatch(registerAccount({
      name: String(form.get("name") ?? ""),
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
      role: String(form.get("role") ?? "student") as "student" | "company" | "mentor",
    }));
    setBusy(false);
    if (registerAccount.fulfilled.match(result)) {
      navigate("/login", {
        replace: true,
        state: { notice: "Account created. Sign in to continue to Lumora." },
      });
    }
  }

  return (
    <AuthFrame title="Create your account" subtitle="Join students, companies, and mentors on Lumora.">
      <form className="form" onSubmit={submit} noValidate>
        <label>Full name<input name="name" autoComplete="name" minLength={2} maxLength={120} required /></label>
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <label>Password
          <PasswordInput
            aria-label="Password"
            name="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => {
              const value = event.target.value;
              setPassword(value);
              setPasswordError(
                passwordError && value.length < 6
                  ? "Password must be at least six characters"
                  : "",
              );
            }}
            minLength={6}
            maxLength={128}
            title="Enter at least six characters"
            aria-invalid={passwordError ? "true" : "false"}
            aria-describedby={passwordError ? "password-error" : undefined}
            required
          />
          {passwordError && <span id="password-error" className="field-error">{passwordError}</span>}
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
