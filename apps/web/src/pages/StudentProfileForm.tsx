import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { apiRequest } from "../lib/api";

type Experience = { company: string; role: string; startMonth?: string; endMonth?: string; summary?: string };
type Certification = { name: string; issuer?: string; issueMonth?: string; credentialUrl?: string };
export interface StudentProfile {
  resumeDocumentId?: string | null;
  college?: string;
  degree?: string;
  branch?: string;
  graduationYear?: number | null;
  cgpa?: number | null;
  phone?: string;
  location?: string;
  bio?: string;
  skills?: { name: string; level: string }[];
  interests?: string[];
  preferredModes?: ("remote" | "onsite" | "hybrid")[];
  preferredLocations?: string[];
  ignoredResumeSkills?: string[];
  experience?: Experience[];
  certifications?: Certification[];
  resumeAnalysisStatus?: string;
  resumeAnalysisError?: string;
  resumeParsed?: {
    fullName?: string | null;
    email?: string | null;
    phone?: string | null;
    professionalSummary?: string | null;
    skills?: string[];
    interests?: string[];
    achievements?: string[];
    education?: { description?: string | null }[];
    experience?: { summary?: string | null }[];
    projects?: { name?: string | null; description?: string | null; technologies?: string[] }[];
    certifications?: { name: string }[];
    parsedAt?: string;
    analysisMethod?: "rules" | "spacy";
    analysisWarnings?: string[];
  };
}

export function StudentProfileForm({ profile, email }: { profile: StudentProfile; email?: string }) {
  const queryClient = useQueryClient();
  const [experience, setExperience] = useState<Experience[]>(profile.experience ?? []);
  const [certifications, setCertifications] = useState<Certification[]>(profile.certifications ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const list = (name: string) => text(name).split(",").map((item) => item.trim()).filter(Boolean);
    const number = (name: string) => text(name) === "" ? null : Number(text(name));
    const skills = list("skills").map((name) => ({
      name, level: profile.skills?.find((skill) => skill.name === name)?.level ?? "intermediate",
    }));
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await apiRequest("/students/me", {
        method: "PUT",
        body: JSON.stringify({
          phone: text("phone"), location: text("location"), bio: text("bio"),
          college: text("college"), degree: text("degree"), branch: text("branch"),
          graduationYear: number("graduationYear"), cgpa: number("cgpa"),
          skills, interests: list("interests"), experience, certifications,
          preferredModes: form.getAll("preferredModes").map(String),
          preferredLocations: list("preferredLocations"),
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ["student-profile"] });
      await queryClient.invalidateQueries({ queryKey: ["internship-recommendations"] });
      setMessage("Profile saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save your profile.");
    } finally {
      setSaving(false);
    }
  }

  function updateExperience(index: number, patch: Partial<Experience>) {
    setExperience((items) => items.map((item, i) => i === index ? { ...item, ...patch } : item));
  }
  function updateCertification(index: number, patch: Partial<Certification>) {
    setCertifications((items) => items.map((item, i) => i === index ? { ...item, ...patch } : item));
  }

  return (
    <form className="surface-card form" onSubmit={(event) => void save(event)}>
      <h2>Personal details</h2>
      {email && <p className="muted">Account email: {email}</p>}
      <label>Phone<input name="phone" maxLength={40} defaultValue={profile.phone ?? ""} /></label>
      <label>Location<input name="location" maxLength={160} defaultValue={profile.location ?? ""} /></label>
      <label>About you<textarea name="bio" maxLength={2000} defaultValue={profile.bio ?? ""} /></label>
      <h2>Education</h2>
      <label>College<input name="college" maxLength={160} defaultValue={profile.college ?? ""} /></label>
      <label>Degree<input name="degree" maxLength={120} defaultValue={profile.degree ?? ""} /></label>
      <label>Branch<input name="branch" maxLength={120} defaultValue={profile.branch ?? ""} /></label>
      <label>Graduation year<input name="graduationYear" type="number" min="2000" max="2100" step="1" defaultValue={profile.graduationYear ?? ""} /></label>
      <label>CGPA (0–10)<input name="cgpa" type="number" min="0" max="10" step="any" defaultValue={profile.cgpa ?? ""} /></label>
      <h2>Technical skills</h2>
      <label>Skills (comma-separated)<input name="skills" defaultValue={(profile.skills ?? []).map((skill) => skill.name).join(", ")} /></label>
      <label>Interests (comma-separated)<input name="interests" defaultValue={(profile.interests ?? []).join(", ")} /></label>
      <label>Preferred locations (comma-separated)<input name="preferredLocations" defaultValue={(profile.preferredLocations ?? []).join(", ")} /></label>
      <fieldset>
        <legend>Preferred work arrangements</legend>
        {(["remote", "onsite", "hybrid"] as const).map((mode) => (
          <label key={mode} className="preference-option">
            <input type="checkbox" name="preferredModes" value={mode} defaultChecked={profile.preferredModes?.includes(mode)} />
            {mode === "onsite" ? "On-site" : mode === "remote" ? "Remote" : "Hybrid"}
          </label>
        ))}
      </fieldset>
      <h2>Experience</h2>
      {experience.map((item, index) => (
        <fieldset key={index} className="form">
          <legend>Experience {index + 1}</legend>
          <label>Company<input required maxLength={160} value={item.company} onChange={(e) => updateExperience(index, { company: e.target.value })} /></label>
          <label>Role<input required maxLength={160} value={item.role} onChange={(e) => updateExperience(index, { role: e.target.value })} /></label>
          <label>Start month<input type="month" value={item.startMonth ?? ""} onChange={(e) => updateExperience(index, { startMonth: e.target.value })} /></label>
          <label>End month<input type="month" value={item.endMonth ?? ""} onChange={(e) => updateExperience(index, { endMonth: e.target.value })} /></label>
          <label>Summary<textarea maxLength={2000} value={item.summary ?? ""} onChange={(e) => updateExperience(index, { summary: e.target.value })} /></label>
          <button type="button" className="button button-secondary" onClick={() => setExperience((items) => items.filter((_, i) => i !== index))}>Remove experience</button>
        </fieldset>
      ))}
      <button type="button" className="button button-secondary" disabled={experience.length >= 50} onClick={() => setExperience((items) => [...items, { company: "", role: "" }])}>Add experience</button>
      <h2>Certifications</h2>
      {certifications.map((item, index) => (
        <fieldset key={index} className="form">
          <legend>Certification {index + 1}</legend>
          <label>Name<input required maxLength={160} value={item.name} onChange={(e) => updateCertification(index, { name: e.target.value })} /></label>
          <label>Issuer<input maxLength={160} value={item.issuer ?? ""} onChange={(e) => updateCertification(index, { issuer: e.target.value })} /></label>
          <label>Issue month<input type="month" value={item.issueMonth ?? ""} onChange={(e) => updateCertification(index, { issueMonth: e.target.value })} /></label>
          <label>Credential URL<input type="url" maxLength={1000} value={item.credentialUrl ?? ""} onChange={(e) => updateCertification(index, { credentialUrl: e.target.value })} /></label>
          <button type="button" className="button button-secondary" onClick={() => setCertifications((items) => items.filter((_, i) => i !== index))}>Remove certification</button>
        </fieldset>
      ))}
      <button type="button" className="button button-secondary" disabled={certifications.length >= 50} onClick={() => setCertifications((items) => [...items, { name: "" }])}>Add certification</button>
      {error && <p className="error-message" role="alert">{error}</p>}
      {message && <p className="success-message" role="status">{message}</p>}
      <button className="button button-primary" disabled={saving}>{saving ? "Saving…" : "Save profile"}</button>
    </form>
  );
}
