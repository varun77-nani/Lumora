import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { useAppSelector } from "../app/hooks";
import { Icon, type IconName } from "../components/Icon";

interface Internship {
  _id: string;
  title: string;
  domain: string;
  description: string;
  location?: string;
  mode: "remote" | "onsite" | "hybrid";
  durationMonths?: number;
  stipendAmount?: number;
  requiredSkills: string[];
  eligibility?: { degrees?: string[]; branches?: string[]; minCGPA?: number; graduationYears?: number[] };
  status: string;
  deadline: string;
}

interface InternshipFormInput {
  title: string;
  domain: string;
  description: string;
  location: string;
  mode: Internship["mode"];
  durationMonths?: number | null;
  stipendAmount?: number | null;
  deadline?: string;
  requiredSkills: string[];
  eligibility: { degrees: string[]; branches: string[]; minCGPA?: number; graduationYears: number[] };
}

interface CompanyApplication {
  _id: string;
  status: string;
  studentId: { name: string; email: string };
  resumeSnapshotDocumentId?: { _id: string; type: string; originalName: string };
  createdAt: string;
}

interface CompanyProfile {
  companyName: string;
  website?: string;
  industry?: string;
  location?: string;
  description?: string;
}

interface CompanyAllocation {
  _id: string;
  status: string;
  studentId: { name: string; email: string };
  internshipId: { title: string };
  mentorId?: { _id: string; name: string };
}

interface CompanyMentor {
  userId: { _id: string; name: string; email: string };
}

export function CompanyProfilePage() {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const profile = useQuery({
    queryKey: ["company-profile"],
    queryFn: () => apiRequest<CompanyProfile>("/companies/me"),
  });
  const save = useMutation({
    mutationFn: (body: Partial<CompanyProfile>) => apiRequest<CompanyProfile>("/companies/me", {
      method: "PUT",
      body: JSON.stringify(body),
    }),
    onSuccess: async () => {
      setMessage("Company profile saved.");
      await queryClient.invalidateQueries({ queryKey: ["company-profile"] });
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Could not save company profile."),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    setMessage("");
    save.mutate({
      companyName: String(form.get("companyName") ?? ""),
      website: String(form.get("website") ?? "") || undefined,
      industry: String(form.get("industry") ?? "") || undefined,
      location: String(form.get("location") ?? "") || undefined,
      description: String(form.get("description") ?? "") || undefined,
    });
  }

  return (
    <section className="page-section">
      <p className="eyebrow">COMPANY PROFILE</p>
      <h1>Your company</h1>
      {profile.isLoading && <p>Loading company profile…</p>}
      {profile.isError && <p className="error-message">Could not load company profile.</p>}
      {profile.data && (
        <form className="surface-card form profile-form" onSubmit={submit}>
          <label>Company name<input name="companyName" defaultValue={profile.data.companyName} minLength={2} maxLength={160} required /></label>
          <label>Website<input name="website" type="url" defaultValue={profile.data.website} /></label>
          <label>Industry<input name="industry" defaultValue={profile.data.industry} maxLength={120} /></label>
          <label>Location<input name="location" defaultValue={profile.data.location} maxLength={160} /></label>
          <label>Description<textarea name="description" defaultValue={profile.data.description} maxLength={5000} rows={5} /></label>
          {error && <p className="error-message" role="alert">{error}</p>}
          {message && <p className="success-message" role="status">{message}</p>}
          <button className="button button-primary" disabled={save.isPending}>Save profile</button>
        </form>
      )}
    </section>
  );
}

export function CompanyDashboard() {
  const { user } = useAppSelector((state) => state.auth);
  const internships = useQuery({
    queryKey: ["company-internships"],
    queryFn: () => apiRequest<Internship[]>("/internships/mine"),
  });
  const listingCount = internships.data?.length ?? 0;
  const publishedCount = internships.data?.filter((item) => item.status === "published").length ?? 0;
  const draftCount = internships.data?.filter((item) => item.status === "draft").length ?? 0;
  const closedCount = internships.data?.filter((item) => item.status === "closed").length ?? 0;

  return (
    <section className="page-section role-dashboard company-dashboard">
      <header className="page-heading dashboard-hero">
        <div>
          <p className="eyebrow">HIRING WORKSPACE</p>
          <h1>Welcome, {user?.name.split(" ")[0]}</h1>
          <p className="muted">Manage your opportunities and keep candidate reviews moving.</p>
        </div>
        <Link className="button button-primary" to="/company/internships">Create an internship</Link>
      </header>
      <div className="metric-grid">
        <CompanyMetric label="All listings" value={internships.data ? listingCount : "—"} icon="internships" />
        <CompanyMetric label="Published" value={internships.data ? publishedCount : "—"} icon="overview" />
        <CompanyMetric label="Drafts" value={internships.data ? draftCount : "—"} icon="applications" />
        <CompanyMetric label="Closed" value={internships.data ? closedCount : "—"} icon="certificates" />
      </div>
      {internships.isError && <p className="error-message">Could not load company listings.</p>}
      <div className="dashboard-grid">
        <article className="surface-card section-card">
          <div className="section-card-heading">
            <h2>Recent listings</h2>
            <Link className="text-link" to="/company/internships">Manage listings</Link>
          </div>
          {internships.isLoading && <p className="muted">Loading listings…</p>}
          {!internships.isLoading && internships.data?.length === 0 && (
            <p className="empty-state">Your published opportunities and drafts will appear here.</p>
          )}
          <div className="data-list">
            {internships.data?.slice(0, 5).map((internship) => (
              <div className="data-row" key={internship._id}>
                <div className="data-row-main">
                  <strong>{internship.title}</strong>
                  <span>{internship.domain} · Deadline {new Date(internship.deadline).toLocaleDateString()}</span>
                </div>
                <span className={`status-badge${internship.status === "published" ? " success" : internship.status === "draft" ? " warning" : ""}`}>
                  {internship.status}
                </span>
              </div>
            ))}
          </div>
        </article>
        <article className="surface-card section-card">
          <h2>Hiring workspace</h2>
          <p className="muted">Your tools for the next stage of hiring are all in one place.</p>
          <div className="quick-links">
            <Link className="quick-link" to="/company/applications">
              <span className="metric-icon"><Icon name="applications" /></span>
              <span><strong>Review candidates</strong><small>Open applications for your roles</small></span>
            </Link>
            <Link className="quick-link" to="/company/allocations">
              <span className="metric-icon"><Icon name="users" /></span>
              <span><strong>Manage interns</strong><small>Assignments and mentor access</small></span>
            </Link>
          </div>
        </article>
      </div>
    </section>
  );
}

function CompanyMetric({ label, value, icon }: {
  label: "All listings" | "Published" | "Drafts" | "Closed";
  value: string | number;
  icon: IconName;
}) {
  const note = {
    "All listings": "Across all statuses",
    Published: "Visible to students",
    Drafts: "Not yet published",
    Closed: "No longer active",
  }[label] ?? "Current workspace";
  return (
    <article className="surface-card metric">
      <div className="metric-copy"><span className="muted">{label}</span><strong>{value}</strong><span className="muted metric-note">{note}</span></div>
      <span className="metric-icon"><Icon name={icon} /></span>
    </article>
  );
}

export function CompanyInternshipsPage() {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<Internship | null>(null);
  const [formVersion, setFormVersion] = useState(0);
  const internships = useQuery({
    queryKey: ["company-internships"],
    queryFn: () => apiRequest<Internship[]>("/internships/mine"),
  });
  const saveInternship = useMutation({
    mutationFn: ({ id, body }: { id?: string; body: InternshipFormInput }) => apiRequest<Internship>(id ? `/internships/${id}` : "/internships", {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(body),
    }),
    onSuccess: async (_result, variables) => {
      setMessage(variables.id ? "Internship updated." : "Internship saved as a draft. Publish it when ready.");
      setEditing(null);
      setFormVersion((current) => current + 1);
      await queryClient.invalidateQueries({ queryKey: ["company-internships"] });
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : "Could not save listing."),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    setMessage("");
    const deadline = String(form.get("deadline"));
    const duration = String(form.get("durationMonths") ?? "");
    const stipend = String(form.get("stipendAmount") ?? "");
    const minCGPA = String(form.get("minCGPA") ?? "");
    saveInternship.mutate({ id: editing?._id, body: {
      title: String(form.get("title") ?? ""),
      domain: String(form.get("domain") ?? ""),
      description: String(form.get("description") ?? ""),
      location: String(form.get("location") ?? ""),
      mode: String(form.get("mode")) as Internship["mode"],
      durationMonths: duration ? Number(duration) : editing ? null : undefined,
      stipendAmount: stipend ? Number(stipend) : editing ? null : undefined,
      deadline: editing && deadline === editing.deadline.slice(0, 10) ? undefined : deadline,
      requiredSkills: String(form.get("requiredSkills") ?? "")
        .split(",").map((skill) => skill.trim()).filter(Boolean),
      eligibility: {
        degrees: String(form.get("degrees") ?? "").split(",").map((value) => value.trim()).filter(Boolean),
        branches: String(form.get("branches") ?? "").split(",").map((value) => value.trim()).filter(Boolean),
        minCGPA: minCGPA ? Number(minCGPA) : undefined,
        graduationYears: String(form.get("graduationYears") ?? "").split(",").map((value) => value.trim()).filter(Boolean).map(Number),
      },
    } });
  }

  async function remove(internship: Internship) {
    if (!window.confirm(`Delete "${internship.title}"? This cannot be undone.`)) return;
    setError("");
    setMessage("");
    try {
      await apiRequest(`/internships/${internship._id}`, { method: "DELETE" });
      if (editing?._id === internship._id) {
        setEditing(null);
        setFormVersion((current) => current + 1);
      }
      setMessage("Internship deleted.");
      await queryClient.invalidateQueries({ queryKey: ["company-internships"] });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete listing.");
    }
  }

  async function publish(id: string) {
    setError("");
    setMessage("");
    try {
      await apiRequest(`/internships/${id}/publish`, { method: "PATCH" });
      setMessage("Internship published.");
      await queryClient.invalidateQueries({ queryKey: ["company-internships"] });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not publish listing.");
    }
  }

  async function closeListing(id: string) {
    setError("");
    setMessage("");
    try {
      await apiRequest(`/internships/${id}/close`, { method: "PATCH" });
      setMessage("Internship closed.");
      await queryClient.invalidateQueries({ queryKey: ["company-internships"] });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not close listing.");
    }
  }

  return (
    <section className="page-section">
      <header className="page-heading">
        <div>
          <p className="eyebrow">HIRING</p>
          <h1>Your internships</h1>
          <p className="muted">Create, review, and publish opportunities for your team.</p>
        </div>
      </header>
      <div className="two-column">
        <form className="surface-card form" key={`${editing?._id ?? "new"}-${formVersion}`} onSubmit={submit}>
          <h2>{editing ? "Edit listing" : "Create a listing"}</h2>
          <label>Role title<input name="title" minLength={3} maxLength={200} defaultValue={editing?.title} required /></label>
          <label>Domain<input name="domain" minLength={2} maxLength={120} defaultValue={editing?.domain} required /></label>
          <label>Description<textarea name="description" minLength={20} maxLength={10000} rows={5} defaultValue={editing?.description} required /></label>
          <label>Location<input name="location" maxLength={160} defaultValue={editing?.location ?? ""} /></label>
          <label>Work mode
            <select name="mode" defaultValue={editing?.mode ?? "remote"}>
              <option value="remote">Remote</option><option value="onsite">On-site</option><option value="hybrid">Hybrid</option>
            </select>
          </label>
          <label>Duration in months<input name="durationMonths" type="number" min={1} max={36} step={1} defaultValue={editing?.durationMonths ?? ""} /></label>
          <label>Monthly stipend<input name="stipendAmount" type="number" min={0} step="any" defaultValue={editing?.stipendAmount ?? ""} /></label>
          <label>Required skills, comma-separated<input name="requiredSkills" defaultValue={editing?.requiredSkills.join(", ") ?? ""} /></label>
          <label>Eligible degrees, comma-separated (optional)<input name="degrees" defaultValue={editing?.eligibility?.degrees?.join(", ") ?? ""} placeholder="e.g. B.Tech, B.Sc" /></label>
          <label>Eligible branches, comma-separated (optional)<input name="branches" defaultValue={editing?.eligibility?.branches?.join(", ") ?? ""} /></label>
          <label>Minimum CGPA on a 10-point scale (optional)<input name="minCGPA" type="number" min={0} max={10} step="any" defaultValue={editing?.eligibility?.minCGPA ?? ""} /></label>
          <label>Eligible graduation years, comma-separated (optional)<input name="graduationYears" defaultValue={editing?.eligibility?.graduationYears?.join(", ") ?? ""} placeholder="e.g. 2027, 2028" /></label>
          <p className="muted">Branch names are matched exactly, ignoring case. Students with a different profile branch or a CGPA below the minimum will not receive this recommendation.</p>
          <label>Application deadline<input name="deadline" type="date" min={editing ? undefined : new Date().toISOString().slice(0, 10)} defaultValue={editing?.deadline.slice(0, 10)} required /></label>
          {error && <p className="error-message" role="alert">{error}</p>}
          {message && <p className="success-message" role="status">{message}</p>}
          <button className="button button-primary" disabled={saveInternship.isPending}>
            {saveInternship.isPending ? "Saving…" : editing ? "Save changes" : "Save draft"}
          </button>
          {editing && <button className="button button-secondary" type="button" disabled={saveInternship.isPending} onClick={() => { setEditing(null); setError(""); setMessage(""); }}>Cancel editing</button>}
        </form>
        <div className="card-list">
          {internships.isLoading && <p>Loading listings…</p>}
          {internships.isError && <p className="error-message">Could not load listings.</p>}
          {internships.data?.map((internship) => (
            <article className="surface-card" key={internship._id}>
              <p className="eyebrow">{internship.domain} · {internship.status}</p>
              <h2>{internship.title}</h2>
              <p className="muted">Deadline {new Date(internship.deadline).toLocaleDateString()}</p>
              <button className="button button-secondary" type="button" disabled={saveInternship.isPending} onClick={() => { setEditing(internship); setFormVersion((current) => current + 1); setError(""); setMessage(""); }}>Edit</button>
              <button className="button button-secondary" type="button" disabled={saveInternship.isPending} onClick={() => void remove(internship)}>Delete</button>
              {internship.status === "draft" && (
                <button className="button button-secondary" onClick={() => void publish(internship._id)}>Publish</button>
              )}
              {internship.status === "published" && (
                <button className="button button-secondary" onClick={() => void closeListing(internship._id)}>Close</button>
              )}
            </article>
          ))}
          {!internships.isLoading && internships.data?.length === 0 && <p className="empty-state">No listings yet.</p>}
        </div>
      </div>
    </section>
  );
}

export function CompanyApplicationsPage() {
  const [internshipId, setInternshipId] = useState("");
  const [error, setError] = useState("");
  const queryClient = useQueryClient();
  const internships = useQuery({
    queryKey: ["company-internships"],
    queryFn: () => apiRequest<Internship[]>("/internships/mine"),
  });
  const applications = useQuery({
    queryKey: ["company-applications", internshipId],
    enabled: Boolean(internshipId),
    queryFn: () => apiRequest<CompanyApplication[]>(`/applications/internship/${internshipId}`),
  });

  async function changeStatus(applicationId: string, status: string) {
    setError("");
    try {
      await apiRequest(`/applications/${applicationId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ internshipId, status }),
      });
      await queryClient.invalidateQueries({ queryKey: ["company-applications", internshipId] });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update application.");
    }
  }

  async function allocate(applicationId: string) {
    setError("");
    try {
      await apiRequest("/allocations", {
        method: "POST",
        body: JSON.stringify({ applicationId }),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["company-applications", internshipId] }),
        queryClient.invalidateQueries({ queryKey: ["company-allocations"] }),
      ]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not allocate intern.");
    }
  }

  async function viewResume(documentId: string) {
    setError("");
    try {
      const result = await apiRequest<{ url: string }>(`/documents/${documentId}/download`);
      window.location.assign(result.url);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not open resume.");
    }
  }

  return (
    <section className="page-section">
      <header className="page-heading">
        <div>
          <p className="eyebrow">CANDIDATES</p>
          <h1>Applications</h1>
          <p className="muted">Review candidate applications and update their progress.</p>
        </div>
      </header>
      <label className="select-field">Choose an internship
        <select value={internshipId} onChange={(event) => setInternshipId(event.target.value)}>
          <option value="">Select a listing</option>
          {internships.data?.map((item) => <option value={item._id} key={item._id}>{item.title}</option>)}
        </select>
      </label>
      {error && <p className="error-message" role="alert">{error}</p>}
      {applications.isLoading && internshipId && <p>Loading candidates…</p>}
      {applications.isError && <p className="error-message">Could not load candidates.</p>}
      <div className="card-list">
        {applications.data?.map((application) => {
          const resumeDocument = application.resumeSnapshotDocumentId;
          return (
            <article className="surface-card candidate-card" key={application._id}>
              <div><h2>{application.studentId.name}</h2><p className="muted">{application.studentId.email} · {application.status}</p></div>
              {resumeDocument && (
                <button className="button button-quiet" onClick={() => void viewResume(resumeDocument._id)}>
                  View {resumeDocument.originalName}
                </button>
              )}
              <select aria-label={`Update status for ${application.studentId.name}`} value={application.status}
                onChange={(event) => void changeStatus(application._id, event.target.value)}>
                <option value="Applied">Applied</option>
                <option value="UnderReview">Under review</option>
                <option value="Shortlisted">Shortlisted</option>
                <option value="Selected">Selected</option>
                <option value="Rejected">Rejected</option>
              </select>
              {application.status === "Selected" && (
                <button className="button button-secondary" onClick={() => void allocate(application._id)}>Allocate intern</button>
              )}
            </article>
          );
        })}
        {applications.data?.length === 0 && <p className="empty-state">No candidates have applied yet.</p>}
      </div>
    </section>
  );
}

export function CompanyAllocationsPage() {
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const allocations = useQuery({
    queryKey: ["company-allocations"],
    queryFn: () => apiRequest<CompanyAllocation[]>("/allocations/company/me"),
  });
  const mentors = useQuery({
    queryKey: ["company-mentors"],
    queryFn: () => apiRequest<CompanyMentor[]>("/mentors/company"),
  });

  async function assignMentor(allocationId: string, mentorId: string) {
    setError("");
    try {
      await apiRequest(`/allocations/${allocationId}/mentor`, {
        method: "PATCH",
        body: JSON.stringify({ mentorId: mentorId || null }),
      });
      await queryClient.invalidateQueries({ queryKey: ["company-allocations"] });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update mentor assignment.");
    }
  }

  async function updateAllocationStatus(allocationId: string, status: "completed" | "terminated") {
    setError("");
    try {
      await apiRequest(`/allocations/${allocationId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await queryClient.invalidateQueries({ queryKey: ["company-allocations"] });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update internship status.");
    }
  }

  async function issueCertificate(allocationId: string) {
    setError("");
    setMessage("");
    try {
      await apiRequest(`/certificates/generate/${allocationId}`, { method: "POST" });
      setMessage("Certificate generation started. The student will see it when the PDF is ready.");
      await queryClient.invalidateQueries({ queryKey: ["company-allocations"] });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not issue certificate.");
    }
  }

  return (
    <section className="page-section">
      <p className="eyebrow">INTERN MANAGEMENT</p>
      <h1>Allocations</h1>
      {(allocations.isLoading || mentors.isLoading) && <p>Loading allocations…</p>}
      {(allocations.isError || mentors.isError) && (
        <p className="error-message" role="alert">Could not load allocation information.</p>
      )}
      {error && <p className="error-message" role="alert">{error}</p>}
      {message && <p className="success-message" role="status">{message}</p>}
      <div className="card-list">
        {allocations.data?.map((allocation) => (
          <article className="surface-card allocation-card" key={allocation._id}>
            <div>
              <p className="eyebrow">{allocation.status} · {allocation.internshipId?.title}</p>
              <h2>{allocation.studentId?.name}</h2>
              <p className="muted">{allocation.studentId?.email}</p>
            </div>
            <label className="select-field">Assigned mentor
              <select value={allocation.mentorId?._id ?? ""}
                onChange={(event) => void assignMentor(allocation._id, event.target.value)}>
                <option value="">Unassigned</option>
                {mentors.data?.map((mentor) => (
                  <option value={mentor.userId._id} key={mentor.userId._id}>
                    {mentor.userId.name} · {mentor.userId.email}
                  </option>
                ))}
              </select>
            </label>
            {allocation.status === "active" && (
              <div className="button-row">
                <button className="button button-secondary" onClick={() => void updateAllocationStatus(allocation._id, "completed")}>
                  Complete internship
                </button>
                <button className="button button-quiet" onClick={() => void updateAllocationStatus(allocation._id, "terminated")}>
                  End allocation
                </button>
              </div>
            )}
            {allocation.status === "completed" && (
              <button className="button button-primary" onClick={() => void issueCertificate(allocation._id)}>
                Issue certificate
              </button>
            )}
          </article>
        ))}
        {allocations.data?.length === 0 && (
          <p className="empty-state">Selected applicants will appear here after you allocate them.</p>
        )}
      </div>
    </section>
  );
}
