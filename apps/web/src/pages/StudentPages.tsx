import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { apiRequest, downloadPdf } from "../lib/api";
import { useAppSelector } from "../app/hooks";
import { Icon, type IconName } from "../components/Icon";
import { StudentProfileForm, type StudentProfile } from "./StudentProfileForm";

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
  deadline: string;
  createdAt?: string;
}

interface Recommendation {
  internship: Internship;
  companyName: string | null;
  match: { score: number; matched_skills: string[]; missing_skills: string[]; rationale: string };
}

function InternshipEligibility({ eligibility }: { eligibility: Internship["eligibility"] }) {
  if (!eligibility || (!eligibility.degrees?.length && !eligibility.branches?.length && !eligibility.graduationYears?.length && eligibility.minCGPA == null)) return null;
  return <div className="muted">
    {Boolean(eligibility.degrees?.length) && <p>Eligible degrees: {eligibility.degrees?.join(", ")}</p>}
    {Boolean(eligibility.branches?.length) && <p>Eligible branches: {eligibility.branches?.join(", ")}</p>}
    {eligibility.minCGPA != null && <p>Minimum CGPA: {eligibility.minCGPA}/10</p>}
    {Boolean(eligibility.graduationYears?.length) && <p>Eligible graduation years: {eligibility.graduationYears?.join(", ")}</p>}
  </div>;
}

interface Application {
  _id: string;
  status: string;
  internshipId: { title: string; companyId: string } | string;
  createdAt: string;
  timeline?: Array<{ status: string; at: string; note?: string }>;
  coverLetter?: string;
}

export function StudentDashboard() {
  const { user } = useAppSelector((state) => state.auth);
  const profile = useQuery({
    queryKey: ["student-profile"],
    queryFn: () => apiRequest<StudentProfile>("/students/me"),
  });
  const applications = useQuery({
    queryKey: ["student-applications"],
    queryFn: () => apiRequest<Application[]>("/applications/me"),
  });
  const tasks = useQuery({
    queryKey: ["tasks"],
    queryFn: () => apiRequest<Array<{ _id: string; title: string; deadline: string; status: string }>>("/tasks/me"),
  });
  const allocations = useQuery({
    queryKey: ["student-allocations"],
    queryFn: () => apiRequest<Array<{ _id: string; status: string; internshipId?: { title: string } }>>("/allocations/me"),
  });
  const recommendations = useQuery({
    queryKey: ["internship-recommendations", user?.id],
    queryFn: () => apiRequest<Recommendation[]>("/internships/recommended", { cache: "no-store" }),
    enabled: Boolean(user?.id),
  });
  const notifications = useQuery({
    queryKey: ["notifications"],
    queryFn: () => apiRequest<Array<{ _id: string; title: string; body: string; createdAt: string; isRead: boolean }>>("/notifications"),
  });

  const applicationList = applications.data ?? [];
  const completedCount = allocations.data?.filter((item) => item.status === "completed").length ?? 0;
  const pendingCount = applicationList.filter((item) => ["Applied", "UnderReview"].includes(item.status)).length;
  const selectedCount = applicationList.filter((item) => item.status === "Selected").length;
  const profileFields = profile.data
    ? [
      profile.data.college,
      profile.data.degree,
      profile.data.branch,
      profile.data.graduationYear,
      profile.data.cgpa,
      profile.data.skills?.length,
      profile.data.resumeDocumentId,
    ].filter(Boolean).length
    : 0;
  const profileCompletion = Math.round(profileFields / 7 * 100);
  const upcomingTasks = (tasks.data ?? [])
    .filter((task) => new Date(task.deadline).getTime() >= Date.now())
    .sort((left, right) => new Date(left.deadline).getTime() - new Date(right.deadline).getTime())
    .slice(0, 3);
  const latestApplications = [...applicationList].slice(0, 4);
  const latestNotifications = [...(notifications.data ?? [])].slice(0, 3);
  const suggestedInternships = (recommendations.data ?? []).slice(0, 3);

  return (
    <section className="page-section">
      <header className="page-heading">
        <div>
          <p className="eyebrow">STUDENT WORKSPACE</p>
          <h1>Good to see you, {user?.name.split(" ")[0]}</h1>
          <p className="muted">A clear view of your applications, work, and next steps.</p>
        </div>
        <Link className="button button-primary" to="/student/internships">
          Explore internships <Icon name="arrow" />
        </Link>
      </header>
      <div className="metric-grid">
        <DashboardMetric icon="applications" label="Total applications" value={applications.data?.length ?? "—"} note="Across all roles" />
        <DashboardMetric icon="tasks" label="In review" value={pendingCount} note="Waiting for an update" />
        <DashboardMetric icon="certificates" label="Approved" value={selectedCount} note="Selected applications" />
        <DashboardMetric icon="attendance" label="Completed internships" value={allocations.data ? completedCount : "—"} note="Finished placements" />
      </div>
      {(profile.isError || applications.isError || tasks.isError || allocations.isError) && (
        <p className="error-message" role="alert">Some dashboard information could not be loaded.</p>
      )}
      <div className="dashboard-grid">
        <div className="dashboard-stack">
          <article className="surface-card section-card">
            <div className="section-card-heading">
              <h2>Recent applications</h2>
              <Link className="text-link" to="/student/applications">View all</Link>
            </div>
            {applications.isLoading && <p className="muted">Loading applications…</p>}
            {!applications.isLoading && latestApplications.length === 0 && (
              <p className="empty-state">Your applications will appear here once you apply.</p>
            )}
            <div className="data-list">
              {latestApplications.map((application) => (
                <div className="data-row" key={application._id}>
                  <div className="data-row-main">
                    <strong>{typeof application.internshipId === "string" ? "Internship application" : application.internshipId.title}</strong>
                    <span>Applied {new Date(application.createdAt).toLocaleDateString()}</span>
                  </div>
                  <StatusBadge status={application.status} />
                </div>
              ))}
            </div>
          </article>
          <article className="surface-card section-card">
            <div className="section-card-heading">
              <h2>Upcoming tasks</h2>
              <Link className="text-link" to="/student/tasks">Open tasks</Link>
            </div>
            {tasks.isLoading && <p className="muted">Loading tasks…</p>}
            {!tasks.isLoading && upcomingTasks.length === 0 && (
              <p className="empty-state">No upcoming tasks. New assignments will show here.</p>
            )}
            <div className="data-list">
              {upcomingTasks.map((task) => (
                <div className="data-row" key={task._id}>
                  <div className="data-row-main">
                    <strong>{task.title}</strong>
                    <span>Due {new Date(task.deadline).toLocaleDateString()}</span>
                  </div>
                  <StatusBadge status={task.status} />
                </div>
              ))}
            </div>
          </article>
          <article className="surface-card section-card">
            <div className="section-card-heading">
              <h2>Recommended internships</h2>
              <Link className="text-link" to="/student/internships">Browse all</Link>
            </div>
            {recommendations.isError && <p className="muted">Recommendations are temporarily unavailable.</p>}
            {!recommendations.isLoading && !recommendations.isError && suggestedInternships.length === 0 && (
              <p className="empty-state">Complete your profile to get more relevant recommendations.</p>
            )}
            <div className="data-list">
              {suggestedInternships.map(({ internship, match, companyName }) => (
                <div className="data-row" key={internship._id}>
                  <div className="data-row-main">
                    <strong>{internship.title}</strong>
                    <span>{companyName || internship.domain}{internship.location ? ` · ${internship.location}` : ""}</span>
                    <span>Matching skills: {match.matched_skills.join(", ") || "None identified"}</span>
                  </div>
                  <span className="status-badge accent">{Math.round(match.score)}% match</span>
                </div>
              ))}
            </div>
          </article>
        </div>
        <div className="dashboard-stack">
          <article className="surface-card section-card">
            <div className="section-card-heading"><h2>Resume analysis</h2><Link className="text-link" to="/student/profile">View analysis</Link></div>
            <p className="muted">Status: {profile.data?.resumeAnalysisStatus || "No resume uploaded"}</p>
            {profile.data?.resumeAnalysisStatus === "completed" && (
              <p className="muted">{profile.data.resumeParsed?.skills?.length ?? 0} skills extracted
                {profile.data.resumeParsed?.parsedAt ? ` · Analyzed ${new Date(profile.data.resumeParsed.parsedAt).toLocaleDateString()}` : ""}
              </p>
            )}
          </article>
          {suggestedInternships[0]?.match.missing_skills.length ? (
            <article className="surface-card section-card">
              <h2>Skills to develop</h2>
              <p className="muted">Missing required skills for {suggestedInternships[0].internship.title}: {suggestedInternships[0].match.missing_skills.join(", ")}.</p>
              <Link className="text-link" to="/student/internships">Review recommendations</Link>
            </article>
          ) : null}
          <article className="surface-card section-card">
            <div className="section-card-heading">
              <h2>Profile completion</h2>
              <Link className="text-link" to="/student/profile">Edit profile</Link>
            </div>
            <p className="muted">A complete profile helps employers understand your experience.</p>
            <div className="progress-meta"><strong>{profile.isLoading ? "—" : `${profileCompletion}%`}</strong><span>Profile strength</span></div>
            <div className="progress-track" role="progressbar" aria-label="Profile completion" aria-valuenow={profileCompletion} aria-valuemin={0} aria-valuemax={100}>
              <div className="progress-value" style={{ width: `${profileCompletion}%` }} />
            </div>
            {profileCompletion < 100 && <p className="muted">Add education, skills, and a resume to complete your profile.</p>}
          </article>
          <article className="surface-card section-card">
            <div className="section-card-heading">
              <h2>Recent notifications</h2>
              <Link className="text-link" to="/student/notifications">View all</Link>
            </div>
            {notifications.isLoading && <p className="muted">Loading updates…</p>}
            {!notifications.isLoading && latestNotifications.length === 0 && (
              <p className="empty-state">You’re all caught up.</p>
            )}
            <div className="data-list">
              {latestNotifications.map((notification) => (
                <div className="data-row" key={notification._id}>
                  <div className="data-row-main">
                    <strong>{notification.title}</strong>
                    <span>{notification.body}</span>
                  </div>
                  {!notification.isRead && <span className="status-badge accent">New</span>}
                </div>
              ))}
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}

export function StudentInternshipsPage() {
  const queryClient = useQueryClient();
  const { user } = useAppSelector((state) => state.auth);
  const [query, setQuery] = useState("");
  const [domain, setDomain] = useState("");
  const [location, setLocation] = useState("");
  const [mode, setMode] = useState("");
  const [durationMonths, setDurationMonths] = useState("");
  const [minimumStipend, setMinimumStipend] = useState("");
  const [skill, setSkill] = useState("");
  const [sort, setSort] = useState("latest");
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const params = new URLSearchParams({ page: String(page), limit: "20", sort });
  if (query.trim()) params.set("search", query.trim());
  if (domain.trim()) params.set("domain", domain.trim());
  if (location.trim()) params.set("location", location.trim());
  if (mode) params.set("mode", mode);
  if (durationMonths) params.set("durationMonths", durationMonths);
  if (minimumStipend) params.set("minimumStipend", minimumStipend);
  if (skill.trim()) params.set("skill", skill.trim());
  const searchParams = params.toString();
  const internships = useQuery({
    queryKey: ["internships", searchParams],
    queryFn: () => apiRequest<Internship[]>(`/internships?${searchParams}`),
  });
  const recommendations = useQuery({
    queryKey: ["internship-recommendations", user?.id],
    queryFn: () => apiRequest<Recommendation[]>("/internships/recommended", { cache: "no-store" }),
    enabled: Boolean(user?.id),
  });
  const profile = useQuery({
    queryKey: ["student-profile", user?.id],
    queryFn: () => apiRequest<StudentProfile>("/students/me"),
    enabled: Boolean(user?.id),
    refetchInterval: (query) =>
      ["pending", "processing"].includes(query.state.data?.resumeAnalysisStatus ?? "") ? 3000 : false,
  });
  useEffect(() => {
    if (profile.data?.resumeAnalysisStatus === "completed") {
      void queryClient.invalidateQueries({ queryKey: ["internship-recommendations"] });
    }
  }, [profile.data?.resumeAnalysisStatus, profile.data?.resumeParsed?.parsedAt, queryClient]);
  const nextParams = new URLSearchParams(searchParams);
  nextParams.set("page", String(page + 1));
  const nextSearchParams = nextParams.toString();
  const nextPage = useQuery({
    queryKey: ["internships", nextSearchParams],
    queryFn: () => apiRequest<Internship[]>(`/internships?${nextSearchParams}`),
    enabled: internships.data?.length === 20,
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
      await queryClient.invalidateQueries({ queryKey: ["internship-recommendations"] });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not apply.");
    }
  }

  const filteredInternships = internships.data ?? [];

  return (
    <section className="page-section">
      <header className="page-heading">
        <div>
          <p className="eyebrow">OPPORTUNITIES</p>
          <h1>Find an internship</h1>
          <p className="muted">Explore current roles and find the right next step for your career.</p>
        </div>
        <Link className="button button-secondary" to="/student/profile">Complete your profile</Link>
      </header>
      {message && <p className="success-message" role="status">{message}</p>}
      {error && <p className="error-message" role="alert">{error}</p>}
      <article className="surface-card section-card recommendation-section">
        <div className="section-card-heading">
          <h2>Recommended for you</h2>
          <button type="button" className="button button-secondary" disabled={recommendations.isFetching} onClick={() => void recommendations.refetch()}>
            {recommendations.isFetching ? "Refreshing…" : "Refresh"}
          </button>
        </div>
        <p className="muted">Matches use your profile and resume. Review the requirements before applying.</p>
        {recommendations.isLoading && <p className="muted" role="status">Loading recommendations…</p>}
        {recommendations.isError && <p className="error-message" role="alert">Could not load recommendations: {recommendations.error instanceof Error ? recommendations.error.message : "Try refreshing."}</p>}
        {!recommendations.isLoading && !recommendations.isError && !recommendations.data?.length && <p className="empty-state">No eligible, unapplied internships are available right now.</p>}
        <div className="card-list">
          {recommendations.data?.slice(0, 5).map(({ internship, companyName, match }) => (
            <article className="surface-card" key={internship._id}>
              <div className="section-card-heading">
                <h2>{internship.title}</h2><span className="status-badge accent">{Math.round(match.score)}% match</span>
              </div>
              <p className="muted">{companyName || "Company not available"} · {internship.domain} · {internship.location || "Location not specified"} · {internship.mode}</p>
              <p className="muted">Matching skills: {match.matched_skills.join(", ") || "None identified"}</p>
              <p className="muted">Skills to learn: {match.missing_skills.join(", ") || "No required skill gaps identified"}</p>
              <p className="muted">{match.rationale}</p>
              <p className="muted">{internship.durationMonths ? `${internship.durationMonths} months` : "Duration not specified"} · {internship.stipendAmount != null ? `₹${internship.stipendAmount.toLocaleString("en-IN")} / month` : "Stipend not specified"} · Apply by {new Date(internship.deadline).toLocaleDateString()}</p>
              <details><summary>View details</summary><p className="muted internship-description">{internship.description}</p><InternshipEligibility eligibility={internship.eligibility} /></details>
              <button className="button button-primary" type="button" onClick={() => void apply(internship._id)}>Apply now</button>
            </article>
          ))}
        </div>
      </article>
      <div className="filter-bar">
        <label className="filter-control filter-search">
          <span>Search roles and skills</span>
          <input value={query} maxLength={160} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Try design, data, or React" />
        </label>
        <label className="filter-control">
          <span>Domain (exact)</span>
          <input value={domain} maxLength={120} onChange={(event) => { setDomain(event.target.value); setPage(1); }} placeholder="Any domain" />
        </label>
        <label className="filter-control">
          <span>Location</span>
          <input value={location} maxLength={160} onChange={(event) => { setLocation(event.target.value); setPage(1); }} placeholder="Any location" />
        </label>
        <label className="filter-control">
          <span>Work arrangement</span>
          <select value={mode} onChange={(event) => { setMode(event.target.value); setPage(1); }}>
            <option value="">All arrangements</option>
            <option value="remote">Remote</option>
            <option value="hybrid">Hybrid</option>
            <option value="onsite">On-site</option>
          </select>
        </label>
        <label className="filter-control">
          <span>Duration in months (exact)</span>
          <input type="number" min={1} max={36} step={1} value={durationMonths} onChange={(event) => { setDurationMonths(event.target.value); setPage(1); }} placeholder="Any duration" />
        </label>
        <label className="filter-control">
          <span>Minimum stipend</span>
          <select value={minimumStipend} onChange={(event) => { setMinimumStipend(event.target.value); setPage(1); }}>
            <option value="">Any stipend</option>
            <option value="5000">₹5,000+</option>
            <option value="10000">₹10,000+</option>
            <option value="20000">₹20,000+</option>
          </select>
        </label>
        <label className="filter-control">
          <span>Required skill</span>
          <input value={skill} maxLength={80} onChange={(event) => { setSkill(event.target.value); setPage(1); }} placeholder="e.g. TypeScript" />
        </label>
        <label className="filter-control">
          <span>Sort by</span>
          <select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }}>
            <option value="latest">Latest</option>
            <option value="stipend">Highest stipend</option>
          </select>
        </label>
      </div>
      {internships.isLoading && <p>Loading opportunities…</p>}
      {internships.isError && <p className="error-message">Could not load internships. Try again.</p>}
      <div className="card-list internship-list">
        {filteredInternships.map((internship) => (
          <article className="surface-card internship-card" key={internship._id}>
            <span className="company-mark" aria-hidden="true">{internship.domain.slice(0, 1).toUpperCase()}</span>
            <div className="internship-content">
              <p className="eyebrow">{internship.domain}</p>
              <h2>{internship.title}</h2>
              <div className="internship-meta">
                <span>{internship.location || "Location not specified"}</span>
                <span>{internship.mode === "onsite" ? "On-site" : internship.mode === "hybrid" ? "Hybrid" : "Remote"}</span>
                <span>{internship.durationMonths ? `${internship.durationMonths} months` : "Duration not specified"}</span>
                <span>{internship.stipendAmount != null ? `₹${internship.stipendAmount.toLocaleString("en-IN")} / month` : "Stipend not specified"}</span>
                <span>Apply by {new Date(internship.deadline).toLocaleDateString()}</span>
              </div>
              <div className="skill-tags">
                {internship.requiredSkills.slice(0, 5).map((requiredSkill) => (
                  <span className="skill-tag" key={requiredSkill}>{requiredSkill}</span>
                ))}
              </div>
              {expandedId === internship._id && <><p className="muted internship-description">{internship.description}</p><InternshipEligibility eligibility={internship.eligibility} /></>}
            </div>
            <div className="internship-actions">
              <button
                className="button button-secondary"
                aria-expanded={expandedId === internship._id}
                onClick={() => setExpandedId((current) => current === internship._id ? null : internship._id)}
              >
                {expandedId === internship._id ? "Hide details" : "View details"}
              </button>
              <button className="button button-primary" onClick={() => void apply(internship._id)}>Apply now</button>
            </div>
          </article>
        ))}
        {!internships.isLoading && !internships.isError && filteredInternships.length === 0 && (
          <p className="empty-state">No internships match those filters. Try broadening your search.</p>
        )}
      </div>
      {nextPage.isError && <p className="error-message">Could not check the next page. <button type="button" onClick={() => void nextPage.refetch()}>Try again</button></p>}
      <nav aria-label="Internship pages">
        <button className="button button-secondary" disabled={page === 1 || internships.isFetching} onClick={() => setPage((current) => current - 1)}>Previous</button>
        <span> Page {page} </span>
        <button className="button button-secondary" disabled={internships.isFetching || filteredInternships.length < 20 || nextPage.isFetching || !nextPage.data?.length} onClick={() => setPage((current) => current + 1)}>Next</button>
      </nav>
    </section>
  );
}

export function StudentApplicationsPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const applications = useQuery({
    queryKey: ["student-applications"],
    queryFn: () => apiRequest<Application[]>("/applications/me"),
  });
  const items = (applications.data ?? []).filter((application) => {
    const title = typeof application.internshipId === "string" ? "internship" : application.internshipId.title;
    const matchesSearch = `${title} ${application.status}`.toLowerCase().includes(search.toLowerCase());
    return matchesSearch && (!statusFilter || application.status === statusFilter);
  });
  const itemsByStatus = applications.data ?? [];
  const inReview = itemsByStatus.filter((application) => ["Applied", "UnderReview"].includes(application.status)).length;
  const approved = itemsByStatus.filter((application) => application.status === "Selected").length;
  const rejected = itemsByStatus.filter((application) => application.status === "Rejected").length;
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <section className="page-section">
      <header className="page-heading">
        <div>
          <p className="eyebrow">YOUR PROGRESS</p>
          <h1>Applications</h1>
          <p className="muted">Follow each application from submission through review.</p>
        </div>
        <Link className="button button-primary" to="/student/internships">Find internships</Link>
      </header>
      <div className="application-stats">
        <article className="surface-card"><span className="muted">Total applications</span><strong>{applications.data?.length ?? "—"}</strong></article>
        <article className="surface-card"><span className="muted">In review</span><strong>{applications.data ? inReview : "—"}</strong></article>
        <article className="surface-card"><span className="muted">Approved</span><strong>{applications.data ? approved : "—"}</strong></article>
        <article className="surface-card"><span className="muted">Not selected</span><strong>{applications.data ? rejected : "—"}</strong></article>
      </div>
      <div className="filter-bar application-filters">
        <label className="filter-control filter-search">
          <span>Search applications</span>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by internship or status" />
        </label>
        <label className="filter-control">
          <span>Status</span>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="">All statuses</option>
            <option value="Applied">Pending</option>
            <option value="UnderReview">In review</option>
            <option value="Shortlisted">Shortlisted</option>
            <option value="Selected">Approved</option>
            <option value="Rejected">Rejected</option>
          </select>
        </label>
      </div>
      {applications.isLoading && <p>Loading applications…</p>}
      {applications.isError && <p className="error-message">Could not load applications.</p>}
      <div className="application-list">
        {items.map((application) => (
          <article className="surface-card application-card" key={application._id}>
            <div className="application-main">
              <strong>{typeof application.internshipId === "string" ? "Internship" : application.internshipId.title}</strong>
              <span className="muted">Company · Submitted {new Date(application.createdAt).toLocaleDateString()}</span>
            </div>
            <div className="application-card-actions">
              <StatusBadge status={application.status} />
              <button
                className="button button-quiet"
                aria-expanded={expandedId === application._id}
                onClick={() => setExpandedId((current) => current === application._id ? null : application._id)}
              >
                {expandedId === application._id ? "Close details" : "View details"}
              </button>
            </div>
            {expandedId === application._id && (
              <div className="application-details">
                <strong>Application timeline</strong>
                {application.timeline?.length
                  ? application.timeline.map((item, index) => (
                    <p className="muted" key={`${application._id}-${index}`}>
                      {item.status} · {new Date(item.at).toLocaleDateString()}
                      {item.note ? ` · ${item.note}` : ""}
                    </p>
                  ))
                  : <p className="muted">Your application has been received.</p>}
              </div>
            )}
          </article>
        ))}
        {!applications.isLoading && items.length === 0 && (
          <p className="empty-state">{applications.data?.length ? "No applications match this search." : "You have not applied to any internships yet."}</p>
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
  const [downloadError, setDownloadError] = useState("");
  const [downloadingResume, setDownloadingResume] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [updatingSkill, setUpdatingSkill] = useState<string | null>(null);
  const profile = useQuery({
    queryKey: ["student-profile"],
    queryFn: () => apiRequest<StudentProfile>("/students/me"),
    refetchInterval: (query) =>
      ["pending", "processing"].includes(query.state.data?.resumeAnalysisStatus ?? "") ? 3000 : false,
  });
  useEffect(() => {
    if (profile.data?.resumeAnalysisStatus === "completed") {
      void queryClient.invalidateQueries({ queryKey: ["internship-recommendations"] });
    }
  }, [profile.data?.resumeAnalysisStatus, profile.data?.resumeDocumentId, queryClient]);

  async function uploadResume(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const selectedFile = new FormData(formElement).get("resume");
    if (!(selectedFile instanceof File)) {
      setUploadError("Choose a PDF resume.");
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
      await queryClient.invalidateQueries({ queryKey: ["internship-recommendations"] });
    } catch (reason) {
      setUploadError(reason instanceof Error ? reason.message : "Could not upload resume.");
      await queryClient.invalidateQueries({ queryKey: ["student-profile"] });
    } finally {
      setUploading(false);
    }
  }

  async function retryAnalysis() {
    setRetrying(true);
    setUploadError("");
    try {
      await apiRequest("/students/me/resume-analysis/retry", { method: "POST" });
      await queryClient.invalidateQueries({ queryKey: ["student-profile"] });
    } catch (reason) {
      setUploadError(reason instanceof Error ? reason.message : "Could not retry analysis.");
    } finally {
      setRetrying(false);
    }
  }

  async function toggleExtractedSkill(skill: string) {
    const ignored = profile.data?.ignoredResumeSkills ?? [];
    const next = ignored.includes(skill) ? ignored.filter((item) => item !== skill) : [...ignored, skill];
    setUpdatingSkill(skill);
    setUploadError("");
    try {
      await apiRequest("/students/me", { method: "PUT", body: JSON.stringify({ ignoredResumeSkills: next }) });
      await queryClient.invalidateQueries({ queryKey: ["student-profile"] });
      await queryClient.invalidateQueries({ queryKey: ["internship-recommendations"] });
    } catch (reason) {
      setUploadError(reason instanceof Error ? reason.message : "Could not update the extracted skill.");
    } finally {
      setUpdatingSkill(null);
    }
  }

  async function downloadResume() {
    const documentId = profile.data?.resumeDocumentId;
    if (!documentId) return;

    setDownloadingResume(true);
    setDownloadError("");
    try {
      await downloadPdf(`/documents/${documentId}/content`);
    } catch (reason) {
      setDownloadError(reason instanceof Error ? reason.message : "Could not download resume.");
    } finally {
      setDownloadingResume(false);
    }
  }

  return (
    <section className="page-section">
      <header className="page-heading">
        <div>
          <p className="eyebrow">YOUR PROFILE</p>
          <h1>{user?.name}</h1>
          <p className="muted">Keep your experience and skills up to date for employers.</p>
        </div>
        <Link className="button button-secondary" to="/student/files">Manage documents</Link>
      </header>
      {profile.isLoading && <p>Loading profile…</p>}
      {profile.isError && <p className="error-message">Could not load your profile.</p>}
      {uploadError && <p className="error-message" role="alert">{uploadError}</p>}
      {profile.data && <StudentProfileForm profile={profile.data} email={user?.email} />}
      {profile.data && (
        <div className="surface-card resume-analysis">
          <h2>Resume analysis</h2>
          <p>Status: {profile.data.resumeAnalysisStatus ? profile.data.resumeAnalysisStatus[0].toUpperCase() + profile.data.resumeAnalysisStatus.slice(1) : "No resume uploaded"}</p>
          {["pending", "processing"].includes(profile.data.resumeAnalysisStatus ?? "") && <p className="muted" role="status">Analyzing your resume. This page will update automatically.</p>}
          {profile.data.resumeAnalysisStatus === "failed" && <>
            <p className="error-message" role="alert">{profile.data.resumeAnalysisError || "Analysis failed. Try again or upload a readable PDF."}</p>
            <button type="button" className="button button-secondary" disabled={retrying} onClick={() => void retryAnalysis()}>{retrying ? "Retrying…" : "Retry analysis"}</button>
          </>}
          {profile.data.resumeAnalysisStatus === "completed" && profile.data.resumeParsed && (
            <>
              <p className="muted">Extracted from your resume. Review these results and correct your profile above; they do not overwrite your entries.</p>
              {profile.data.resumeParsed.analysisMethod && <p className="muted">Analysis method: {profile.data.resumeParsed.analysisMethod === "spacy" ? "Local NLP and rules" : "Rules"}</p>}
              {profile.data.resumeParsed.analysisWarnings?.map((warning) => <p className="error-message" role="status" key={warning}>{warning}</p>)}
              {profile.data.resumeParsed.fullName && <p><strong>Name:</strong> {profile.data.resumeParsed.fullName}</p>}
              {profile.data.resumeParsed.email && <p><strong>Email:</strong> {profile.data.resumeParsed.email}</p>}
              {profile.data.resumeParsed.phone && <p><strong>Phone:</strong> {profile.data.resumeParsed.phone}</p>}
              {profile.data.resumeParsed.professionalSummary && <p><strong>Summary:</strong> {profile.data.resumeParsed.professionalSummary}</p>}
              <h3>Extracted skills</h3>
              <p className="muted">Exclude an incorrect skill from matching. Skills you entered manually remain included.</p>
              {profile.data.resumeParsed.skills?.length ? <div className="extracted-skills">
                {profile.data.resumeParsed.skills.map((skill) => (
                  <button type="button" className="button button-secondary" key={skill} disabled={updatingSkill !== null} onClick={() => void toggleExtractedSkill(skill)}>
                    {skill} · {profile.data?.ignoredResumeSkills?.includes(skill) ? "Include" : "Exclude"}
                  </button>
                ))}
              </div> : <p className="muted">None detected</p>}
              {!!profile.data.resumeParsed.interests?.length && <p><strong>Interests:</strong> {profile.data.resumeParsed.interests.join(", ")}</p>}
              {!!profile.data.resumeParsed.achievements?.length && <p><strong>Achievements:</strong> {profile.data.resumeParsed.achievements.join("; ")}</p>}
              {(["education", "experience", "projects", "certifications"] as const).map((section) => {
                const items = profile.data?.resumeParsed?.[section] ?? [];
                return <div key={section}><h3>{section[0].toUpperCase() + section.slice(1)}</h3>
                  {items.length ? <ul>{items.map((item, index) => <li key={index}>{"description" in item && item.description || "summary" in item && item.summary || "name" in item && item.name || "No details detected"}</li>)}</ul> : <p className="muted">None detected</p>}
                </div>;
              })}
            </>
          )}
        </div>
      )}
      <form className="surface-card form" onSubmit={(event) => void uploadResume(event)}>
        <h2>Resume</h2>
        <label>Upload PDF (max 10 MB)
          <input name="resume" type="file" accept=".pdf,application/pdf" required />
        </label>
        {uploadMessage && <p className="success-message" role="status">{uploadMessage}</p>}
        {profile.data?.resumeDocumentId && (
          <div>
            <button
              type="button"
              className="button button-secondary"
              disabled={downloadingResume}
              onClick={() => void downloadResume()}
            >
              {downloadingResume ? "Preparing download…" : "Download Resume"}
            </button>
            {downloadError && <p className="error-message" role="alert">{downloadError}</p>}
          </div>
        )}
        <button className="button button-primary" disabled={uploading}>
          {uploading ? "Uploading…" : "Upload resume"}
        </button>
      </form>
    </section>
  );
}

function DashboardMetric({
  icon,
  label,
  value,
  note,
}: {
  icon: IconName;
  label: string;
  value: string | number;
  note: string;
}) {
  return (
    <article className="surface-card metric">
      <div className="metric-copy">
        <span className="muted">{label}</span>
        <strong>{value}</strong>
        <span className="muted metric-note">{note}</span>
      </div>
      <span className="metric-icon"><Icon name={icon} /></span>
    </article>
  );
}

function StatusBadge({ status }: { status: string }) {
  const labels: Record<string, string> = {
    Applied: "Pending",
    UnderReview: "In review",
    Shortlisted: "Shortlisted",
    Selected: "Approved",
    Rejected: "Rejected",
    completed: "Completed",
    active: "In progress",
    pending: "Pending",
    reviewed: "Reviewed",
  };
  const tone = ["Selected", "completed", "reviewed"].includes(status)
    ? "success"
    : ["Rejected"].includes(status)
      ? "danger"
      : ["Applied", "UnderReview", "pending"].includes(status)
        ? "warning"
        : status === "Shortlisted"
          ? "accent"
          : "";
  return <span className={`status-badge${tone ? ` ${tone}` : ""}`}>{labels[status] ?? status}</span>;
}
