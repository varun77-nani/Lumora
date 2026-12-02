import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../lib/api";
import { useAppSelector } from "../app/hooks";

interface Internship {
  _id: string;
  title: string;
  domain: string;
  description: string;
  location?: string;
  mode: string;
  requiredSkills: string[];
  deadline: string;
}

interface Application {
  _id: string;
  status: string;
  internshipId: { title: string; companyId: string } | string;
  createdAt: string;
}

export function StudentDashboard() {
  const { user } = useAppSelector((state) => state.auth);
  const profile = useQuery({
    queryKey: ["student-profile"],
    queryFn: () => apiRequest<Record<string, unknown>>("/students/me"),
  });
  const applications = useQuery({
    queryKey: ["student-applications"],
    queryFn: () => apiRequest<Application[]>("/applications/me"),
  });
  return (
    <section className="page-section">
      <p className="eyebrow">STUDENT DASHBOARD</p>
      <h1>Welcome, {user?.name}</h1>
      <p className="muted">Your internship journey starts here.</p>
      <div className="metric-grid">
        <Metric label="Applications" value={applications.data?.length ?? "—"} />
        <Metric label="Profile status" value={profile.data ? "Started" : "Loading"} />
        <Metric label="Next step" value="Explore roles" />
      </div>
      <a className="button button-primary" href="/student/internships">Browse internships</a>
      {applications.isError && <p className="error-message">Could not load your applications.</p>}
    </section>
  );
}

export function StudentInternshipsPage() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const internships = useQuery({
    queryKey: ["internships", search],
    queryFn: () => {
      const params = new URLSearchParams({ limit: "50" });
      if (search) params.set("q", search);
      return apiRequest<Internship[]>(`/internships?${params.toString()}`);
    },
  });

  async function apply(internshipId: string) {
    setError("");
    setMessage("");
    try {
      await apiRequest("/applications", {
        method: "POST",
        body: JSON.stringify({ internshipId }),
      });
      setMessage("Application submitted.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not apply.");
    }
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(query.trim());
  }

  return (
    <section className="page-section">
      <p className="eyebrow">OPPORTUNITIES</p>
      <h1>Find an internship</h1>
      <form className="search-form" onSubmit={submitSearch}>
        <label className="visually-hidden" htmlFor="internship-search">Search internships</label>
        <input id="internship-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search roles, skills, or domains" />
        <button className="button button-primary">Search</button>
      </form>
      {message && <p className="success-message" role="status">{message}</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
      {internships.isLoading && <p>Loading opportunities…</p>}
      {internships.isError && <p className="error-message">Could not load internships. Try again.</p>}
      <div className="card-list">
        {internships.data?.map((internship) => (
          <article className="surface-card opportunity-card" key={internship._id}>
            <div>
              <p className="eyebrow">{internship.domain} · {internship.mode}</p>
              <h2>{internship.title}</h2>
              <p className="muted">{internship.location || "Location not specified"} · Apply by {new Date(internship.deadline).toLocaleDateString()}</p>
              <p>{internship.description}</p>
              {!!internship.requiredSkills.length && <p className="skill-list">{internship.requiredSkills.join(" · ")}</p>}
            </div>
            <button className="button button-secondary" onClick={() => void apply(internship._id)}>Apply</button>
          </article>
        ))}
        {!internships.isLoading && internships.data?.length === 0 && (
          <p className="empty-state">No open internships match your search yet.</p>
        )}
      </div>
    </section>
  );
}

export function StudentApplicationsPage() {
  const applications = useQuery({
    queryKey: ["student-applications"],
    queryFn: () => apiRequest<Application[]>("/applications/me"),
  });
  return (
    <section className="page-section">
      <p className="eyebrow">YOUR PROGRESS</p>
      <h1>Applications</h1>
      {applications.isLoading && <p>Loading applications…</p>}
      {applications.isError && <p className="error-message">Could not load applications.</p>}
      <div className="card-list">
        {applications.data?.map((application) => (
          <article className="surface-card" key={application._id}>
            <h2>{typeof application.internshipId === "string" ? "Internship" : application.internshipId.title}</h2>
            <p className="muted">Status: <strong>{application.status}</strong></p>
            <p className="muted">Applied {new Date(application.createdAt).toLocaleDateString()}</p>
          </article>
        ))}
        {!applications.isLoading && applications.data?.length === 0 && (
          <p className="empty-state">You have not applied to any internships yet.</p>
        )}
      </div>
    </section>
  );
}

export function StudentProfilePage() {
  const { user } = useAppSelector((state) => state.auth);
  const queryClient = useQueryClient();
  const [uploadError, setUploadError] = useState("");
  const [uploadMessage, setUploadMessage] = useState("");
  const [uploading, setUploading] = useState(false);
  const profile = useQuery({
    queryKey: ["student-profile"],
    queryFn: () => apiRequest<Record<string, unknown>>("/students/me"),
  });

  async function uploadResume(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const selectedFile = new FormData(formElement).get("resume");
    if (!(selectedFile instanceof File)) {
      setUploadError("Choose a PDF or DOCX resume.");
      return;
    }
    const form = new FormData();
    form.append("type", "resume");
    form.append("file", selectedFile);
    setUploading(true);
    setUploadError("");
    setUploadMessage("");
    try {
      await apiRequest("/documents", { method: "POST", body: form });
      setUploadMessage("Resume uploaded. AI analysis is processing.");
      formElement.reset();
      await queryClient.invalidateQueries({ queryKey: ["student-profile"] });
    } catch (reason) {
      setUploadError(reason instanceof Error ? reason.message : "Could not upload resume.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="page-section">
      <p className="eyebrow">YOUR PROFILE</p>
      <h1>{user?.name}</h1>
      {profile.isLoading && <p>Loading profile…</p>}
      {profile.isError && <p className="error-message">Could not load your profile.</p>}
      {profile.data && (
        <div className="surface-card">
          <p><strong>College:</strong> {String(profile.data.college || "Not added")}</p>
          <p><strong>Degree:</strong> {String(profile.data.degree || "Not added")}</p>
          <p><strong>Branch:</strong> {String(profile.data.branch || "Not added")}</p>
          <p><strong>Resume analysis:</strong> {String(profile.data.resumeAnalysisStatus || "No resume uploaded")}</p>
          {typeof profile.data.resumeParsed === "object" && profile.data.resumeParsed !== null && (
            <p><strong>Extracted skills:</strong> {((profile.data.resumeParsed as { skills?: string[] }).skills ?? []).join(", ") || "No skills detected"}</p>
          )}
        </div>
      )}
      <form className="surface-card form" onSubmit={(event) => void uploadResume(event)}>
        <h2>Resume</h2>
        <label>Upload PDF or DOCX (max 10 MB)
          <input name="resume" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" required />
        </label>
        {uploadError && <p className="error-message" role="alert">{uploadError}</p>}
        {uploadMessage && <p className="success-message" role="status">{uploadMessage}</p>}
        <button className="button button-primary" disabled={uploading}>
          {uploading ? "Uploading…" : "Upload resume"}
        </button>
      </form>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return <article className="surface-card metric"><span className="muted">{label}</span><strong>{value}</strong></article>;
}
