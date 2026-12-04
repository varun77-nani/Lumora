import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../lib/api";

interface TwoFactorSetup {
  secret: string;
  qrCodeDataUrl: string;
}

export function SecurityPage() {
  const queryClient = useQueryClient();
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [message, setMessage] = useState("");
  const status = useQuery({
    queryKey: ["two-factor-status"],
    queryFn: () => apiRequest<{ enabled: boolean }>("/auth/2fa"),
  });
  const startSetup = useMutation({
    mutationFn: (password: string) =>
      apiRequest<TwoFactorSetup>("/auth/2fa/setup", {
        method: "POST",
        body: JSON.stringify({ password }),
      }),
    onSuccess: (result) => {
      setSetup(result);
      setMessage("");
    },
  });
  const enable = useMutation({
    mutationFn: (code: string) =>
      apiRequest<{ enabled: true }>("/auth/2fa/enable", {
        method: "POST",
        body: JSON.stringify({ code }),
      }),
    onSuccess: async () => {
      setSetup(null);
      setMessage("Two-factor authentication is enabled.");
      await queryClient.invalidateQueries({ queryKey: ["two-factor-status"] });
    },
  });
  const disable = useMutation({
    mutationFn: (credentials: { password: string; code: string }) =>
      apiRequest<{ enabled: false }>("/auth/2fa/disable", {
        method: "POST",
        body: JSON.stringify(credentials),
      }),
    onSuccess: async () => {
      setMessage("Two-factor authentication is disabled.");
      await queryClient.invalidateQueries({ queryKey: ["two-factor-status"] });
    },
  });

  function submitSetup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    startSetup.mutate(String(new FormData(event.currentTarget).get("password") ?? ""));
  }

  function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    enable.mutate(String(new FormData(event.currentTarget).get("code") ?? ""));
  }

  function submitDisable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setMessage("");
    disable.mutate({
      password: String(form.get("password") ?? ""),
      code: String(form.get("code") ?? ""),
    });
  }

  const mutationError = startSetup.error ?? enable.error ?? disable.error;

  return (
    <section className="page-section">
      <p className="eyebrow">ACCOUNT</p>
      <h1>Security</h1>
      <p className="muted">Protect your Lumora account with a time-based code from Google Authenticator or another authenticator app.</p>
      {status.isLoading && <p>Loading security settings…</p>}
      {status.isError && <p className="error-message" role="alert">Could not load security settings.</p>}
      {message && <p className="success-message" role="status">{message}</p>}
      {mutationError && <p className="error-message" role="alert">{mutationError.message}</p>}

      {status.data && !status.data.enabled && !setup && (
        <article className="surface-card security-card">
          <h2>Two-factor authentication is off</h2>
          <p className="muted">You’ll use an authenticator code in addition to your password when signing in.</p>
          <form className="form" onSubmit={submitSetup}>
            <label>
              Current password
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
            <button className="button button-primary" disabled={startSetup.isPending}>
              {startSetup.isPending ? "Preparing setup…" : "Set up authenticator"}
            </button>
          </form>
        </article>
      )}

      {setup && (
        <article className="surface-card security-card">
          <h2>Connect your authenticator app</h2>
          <p className="muted">Scan this QR code, then enter the current 6-digit code from the app to finish setup.</p>
          <img className="totp-qr" src={setup.qrCodeDataUrl} alt="Authenticator setup QR code" />
          <p className="muted">Can’t scan it? Enter this setup key manually:</p>
          <code className="totp-secret">{setup.secret}</code>
          <form className="form" onSubmit={submitCode}>
            <label>
              6-digit authentication code
              <input name="code" type="text" inputMode="numeric" autoComplete="one-time-code"
                pattern="[0-9]{6}" maxLength={6} required />
            </label>
            <button className="button button-primary" disabled={enable.isPending}>
              {enable.isPending ? "Verifying…" : "Verify and enable"}
            </button>
            <button className="button button-quiet" type="button" onClick={() => setSetup(null)}>Cancel setup</button>
          </form>
        </article>
      )}

      {status.data?.enabled && (
        <article className="surface-card security-card">
          <h2>Two-factor authentication is on</h2>
          <p className="muted">A code from your authenticator app is required each time you sign in.</p>
          <form className="form" onSubmit={submitDisable}>
            <label>
              Current password
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
            <label>
              6-digit authentication code
              <input name="code" type="text" inputMode="numeric" autoComplete="one-time-code"
                pattern="[0-9]{6}" maxLength={6} required />
            </label>
            <button className="button button-secondary" disabled={disable.isPending}>
              {disable.isPending ? "Disabling…" : "Disable two-factor authentication"}
            </button>
          </form>
        </article>
      )}
    </section>
  );
}
