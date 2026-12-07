import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useAppSelector } from "../app/hooks";
import { apiRequest } from "../lib/api";
import { PasswordInput } from "../components/PasswordInput";

export function SecurityPage() {
  const { user } = useAppSelector((state) => state.auth);
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ secret: string; qrCodeDataUrl: string } | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const status = useQuery({
    queryKey: ["two-factor-status", user?.id],
    queryFn: () => apiRequest<{ enabled: boolean }>("/auth/2fa"),
    enabled: Boolean(user),
  });

  async function startSetup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    try {
      const result = await apiRequest<{ secret: string; qrCodeDataUrl: string }>("/auth/2fa/setup", {
        method: "POST",
        body: JSON.stringify({ password }),
      });
      setSetup(result);
      setCode("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start authenticator setup.");
    }
  }

  const completeSetup = useMutation({
    mutationFn: () => apiRequest<{ enabled: boolean }>("/auth/2fa/setup/complete", {
      method: "POST",
      body: JSON.stringify({ code }),
    }),
    onSuccess: async () => {
      setSetup(null);
      setPassword("");
      setCode("");
      setError("");
      setMessage("Google Authenticator is now active.");
      await queryClient.invalidateQueries({ queryKey: ["two-factor-status", user?.id] });
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Could not complete authenticator setup."),
  });

  const disableSetup = useMutation({
    mutationFn: () => apiRequest<{ enabled: boolean }>("/auth/2fa/disable", {
      method: "POST",
      body: JSON.stringify({ password, code }),
    }),
    onSuccess: async () => {
      setPassword("");
      setCode("");
      setError("");
      setMessage("Google Authenticator is disabled.");
      await queryClient.invalidateQueries({ queryKey: ["two-factor-status", user?.id] });
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Could not disable authenticator."),
  });

  return (
    <section className="page-section">
      <p className="eyebrow">ACCOUNT</p>
      <h1>Security</h1>
      <p className="muted">
        Google Authenticator is optional and can be enabled or disabled from this profile settings page.
      </p>
      {status.isLoading && <p>Loading security settings…</p>}
      {status.isError && <p className="error-message" role="alert">
        Could not load security settings. <button className="button button-quiet" onClick={() => void status.refetch()}>Try again</button>
      </p>}
      {status.data && (
        <article className="surface-card security-card">
          <span className={`status-badge ${status.data.enabled ? "success" : "warning"}`}>
            {status.data.enabled ? "Active" : "Setup required"}
          </span>
          <h2>          {status.data.enabled ? "Authenticator is linked" : "Authenticator is optional"}</h2>
          <p className="muted">
            {status.data.enabled
              ? "New sign-ins require a current 6-digit code from your authenticator app."
            : "Enable Google Authenticator to add a second sign-in verification step."}
          </p>
          {error && <p className="error-message" role="alert">{error}</p>}
          {message && <p className="success-message" role="status">{message}</p>}
          {!status.data.enabled && !setup && (
          <form className="form" onSubmit={startSetup}>
            <label>Current password
              <PasswordInput aria-label="Current password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={1} maxLength={128} required />
            </label>
            <button className="button button-primary">Set up authenticator</button>
          </form>
          )}
          {!status.data.enabled && setup && (
          <div className="form">
            <img className="totp-qr" src={setup.qrCodeDataUrl} alt="Google Authenticator setup QR code" />
            <p className="form-note">Scan with Google Authenticator, or enter this setup key:</p>
            <code className="totp-secret">{setup.secret}</code>
            <label>Authenticator code
              <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} pattern="[0-9]{6}" maxLength={6} required />
            </label>
            <button className="button button-primary" disabled={code.length !== 6 || completeSetup.isPending} onClick={() => completeSetup.mutate()}>
              {completeSetup.isPending ? "Verifying…" : "Enable authenticator"}
            </button>
          </div>
          )}
          {status.data.enabled && (
          <form className="form" onSubmit={(event) => { event.preventDefault(); disableSetup.mutate(); }}>
            <label>Current password
              <PasswordInput aria-label="Current password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={1} maxLength={128} required />
            </label>
            <label>Authenticator code
              <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} pattern="[0-9]{6}" maxLength={6} required />
            </label>
            <button className="button button-quiet" disabled={code.length !== 6 || disableSetup.isPending}>
              {disableSetup.isPending ? "Disabling…" : "Disable authenticator"}
            </button>
          </form>
          )}
        </article>
      )}
    </section>
  );
}
