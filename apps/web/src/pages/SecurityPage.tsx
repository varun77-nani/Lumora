import { useQuery } from "@tanstack/react-query";
import { useAppSelector } from "../app/hooks";
import { apiRequest } from "../lib/api";

export function SecurityPage() {
  const { user } = useAppSelector((state) => state.auth);
  const status = useQuery({
    queryKey: ["two-factor-status", user?.id],
    queryFn: () => apiRequest<{ enabled: boolean }>("/auth/2fa"),
    enabled: Boolean(user),
  });

  return (
    <section className="page-section">
      <p className="eyebrow">ACCOUNT</p>
      <h1>Security</h1>
      <p className="muted">
        Google Authenticator is required for every Lumora account. Setup and verification happen on the sign-in page.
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
          <h2>{status.data.enabled ? "Authenticator is linked" : "Set up Google Authenticator at sign-in"}</h2>
          <p className="muted">
            {status.data.enabled
              ? "New sign-ins require a current 6-digit code from your authenticator app."
              : "Sign out and sign in again to scan the setup QR code."}
          </p>
        </article>
      )}
    </section>
  );
}
