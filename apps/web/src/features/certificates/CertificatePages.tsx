import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { LogoMark } from "../../components/LogoMark";
import { ThemeToggle } from "../../components/ThemeToggle";
import { apiRequest } from "../../lib/api";

interface CertificateItem {
  _id: string;
  certificateNumber: string;
  status: "pending" | "ready" | "failed";
  issuedAt: string;
  internshipId?: { title: string };
  downloadPath?: string;
}

interface VerifiedCertificate {
  valid: boolean;
  certificateNumber: string;
  issuedAt: string;
  student: { name: string };
  internship: { title: string };
}

export function StudentCertificatesPage() {
  const download = useMutation({
    mutationFn: (path: string) => apiRequest<{ url: string }>(path),
    onSuccess: ({ url }) => window.location.assign(url),
  });
  const certificates = useQuery({
    queryKey: ["student-certificates"],
    queryFn: () => apiRequest<CertificateItem[]>("/certificates/me"),
    refetchInterval: (query) => query.state.data?.some((item) => item.status === "pending") ? 5000 : false,
  });

  return (
    <section className="page-section">
      <p className="eyebrow">COMPLETED INTERNSHIPS</p>
      <h1>Certificates</h1>
      {certificates.isLoading && <p>Loading certificates…</p>}
      {certificates.isError && <p className="error-message">Could not load certificates.</p>}
      {download.isError && <p className="error-message" role="alert">
        {download.error instanceof Error ? download.error.message : "Could not download certificate."}
      </p>}
      <div className="card-list">
        {certificates.data?.map((certificate) => (
          <article className="surface-card" key={certificate._id}>
            <p className="eyebrow">{certificate.certificateNumber}</p>
            <h2>{certificate.internshipId?.title ?? "Internship completion"}</h2>
            <p className="muted">Issued {new Date(certificate.issuedAt).toLocaleDateString()} · PDF {certificate.status}</p>
            {certificate.status === "ready" && certificate.downloadPath && (
              <button
                className="button button-primary"
                disabled={download.isPending}
                onClick={() => download.mutate(certificate.downloadPath!)}
              >
                Download certificate
              </button>
            )}
            {certificate.status === "failed" && (
              <p className="error-message">Certificate generation failed. Contact your company to retry issuance.</p>
            )}
          </article>
        ))}
        {certificates.data?.length === 0 && (
          <p className="empty-state">Certificates will appear here after an internship is completed and issued.</p>
        )}
      </div>
    </section>
  );
}

export function CertificateVerificationPage() {
  const { hash } = useParams();
  const certificate = useQuery({
    queryKey: ["certificate-verification", hash],
    enabled: Boolean(hash),
    queryFn: () => apiRequest<VerifiedCertificate>(`/certificates/verify/${hash}`),
    retry: false,
  });

  return (
    <main className="page-section">
      <div className="verification-header">
        <Link className="brand" to="/"><LogoMark />Lumora</Link>
        <ThemeToggle />
      </div>
      <p className="eyebrow">CERTIFICATE VERIFICATION</p>
      <h1>Verification result</h1>
      {certificate.isLoading && <p>Checking certificate…</p>}
      {certificate.isError && <p className="error-message" role="alert">This certificate could not be verified.</p>}
      {certificate.data?.valid && (
        <article className="surface-card">
          <p className="success-message">Verified certificate</p>
          <h2>{certificate.data.certificateNumber}</h2>
          <p>This certificate was issued to <strong>{certificate.data.student.name}</strong> for completing <strong>{certificate.data.internship.title}</strong>.</p>
          <p className="muted">Issued {new Date(certificate.data.issuedAt).toLocaleDateString()}</p>
        </article>
      )}
    </main>
  );
}
