import { useState, type FormEvent } from "react";
import type { DocumentType, Role } from "@lumora/shared-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAppSelector } from "../app/hooks";
import { apiRequest } from "../lib/api";

interface UploadedDocument {
  id: string;
  type: DocumentType;
  originalName: string;
  sizeBytes: number;
  createdAt: string;
}

const documentLabels: Record<DocumentType, string> = {
  resume: "Resume",
  offerLetter: "Offer letter",
  report: "Report",
  certificate: "Certificate",
};

function uploadableTypes(role: Role): DocumentType[] {
  return role === "student"
    ? ["resume", "offerLetter", "report"]
    : ["offerLetter", "report"];
}

function formatBytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentsPage() {
  const role = useAppSelector((state) => state.auth.user?.role);
  const queryClient = useQueryClient();
  const [selectedType, setSelectedType] = useState<DocumentType>(
    role === "student" ? "resume" : "report",
  );
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const documents = useQuery({
    queryKey: ["my-documents"],
    queryFn: () => apiRequest<UploadedDocument[]>("/documents/me"),
  });
  const upload = useMutation({
    mutationFn: (body: FormData) =>
      apiRequest<UploadedDocument>("/documents", { method: "POST", body }),
    onSuccess: async () => {
      setError("");
      setMessage("File uploaded successfully.");
      await queryClient.invalidateQueries({ queryKey: ["my-documents"] });
    },
    onError: (reason) => {
      setError(reason instanceof Error ? reason.message : "Could not upload file.");
    },
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const file = form.get("file");
    const type = form.get("type");
    if (!(file instanceof File) || file.size === 0) {
      setError("Choose a file to upload.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("File must be smaller than 10 MB.");
      return;
    }
    const selectedType = uploadableTypes(role ?? "student").find((allowed) => allowed === type);
    if (!selectedType) {
      setError("Choose a valid file type.");
      return;
    }

    setError("");
    setMessage("");
    const body = new FormData();
    body.append("type", selectedType);
    body.append("file", file);
    try {
      await upload.mutateAsync(body);
      formElement.reset();
    } catch {
      // The mutation exposes its error in the form.
    }
  }

  async function download(documentId: string) {
    setError("");
    try {
      const result = await apiRequest<{ url: string; fileName: string; mimeType: string }>(
        `/documents/${documentId}/download`,
      );
      try {
        const response = await fetch(result.url, { credentials: "omit" });
        if (!response.ok) throw new Error(`Download failed (${response.status})`);
        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = objectUrl;
        anchor.download = result.fileName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(objectUrl);
      } catch {
        window.location.assign(result.url);
      }

    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not download file.");
    }
  }

  async function view(documentId: string) {
    setError("");
    const viewWindow = window.open("about:blank", "_blank");
    if (viewWindow) viewWindow.opener = null;
    try {
      const result = await apiRequest<{ url: string; fileName: string; mimeType: string }>(
        `/documents/${documentId}/download`,
      );
      if (viewWindow) viewWindow.location.href = result.url;
      else window.open(result.url, "_blank", "noopener,noreferrer");
    } catch (reason) {
      viewWindow?.close();
      setError(reason instanceof Error ? reason.message : "Could not open file.");
    }
  }

  return (
    <section className="page-section">
      <p className="eyebrow">YOUR ACCOUNT</p>
      <h1>My files</h1>
      <p className="muted">Upload and securely access your PDF or DOCX files. Files must be under 10 MB.</p>
      <form className="surface-card form document-upload" onSubmit={(event) => void submit(event)}>
        <h2>Upload a file</h2>
        <label>
          File type
          <select
            name="type"
            value={selectedType}
            onChange={(event) => setSelectedType(event.target.value as DocumentType)}
          >
            {uploadableTypes(role ?? "student").map((type) => (
              <option value={type} key={type}>{documentLabels[type]}</option>
            ))}
          </select>
        </label>
        <label>
          Choose a {selectedType === "resume" ? "PDF" : "PDF or DOCX"} file
          <input
            name="file"
            type="file"
            accept={selectedType === "resume"
              ? ".pdf,application/pdf"
              : ".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"}
            required
          />
        </label>
        {error && <p className="error-message" role="alert">{error}</p>}
        {message && <p className="success-message" role="status">{message}</p>}
        <button className="button button-primary" disabled={upload.isPending}>
          {upload.isPending ? "Uploading…" : "Upload file"}
        </button>
      </form>

      <div className="card-list">
        <h2>Uploaded files</h2>
        {documents.isLoading && <p>Loading files…</p>}
        {documents.isError && <p className="error-message" role="alert">Could not load your files.</p>}
        {documents.data?.map((document) => (
          <article className="surface-card document-card" key={document.id}>
            <div>
              <h2>{document.originalName}</h2>
              <p className="muted">
                {documentLabels[document.type]} · {formatBytes(document.sizeBytes)} ·{" "}
                {new Date(document.createdAt).toLocaleDateString()}
              </p>
            </div>
            <div className="document-actions">
              {document.type === "resume" && (
                <button className="button button-secondary" onClick={() => void view(document.id)}>
                  View
                </button>
              )}
              <button className="button button-primary" onClick={() => void download(document.id)}>
                Download
              </button>
            </div>
          </article>
        ))}
        {!documents.isLoading && documents.data?.length === 0 && (
          <p className="empty-state">You haven’t uploaded any files yet.</p>
        )}
      </div>
    </section>
  );
}
