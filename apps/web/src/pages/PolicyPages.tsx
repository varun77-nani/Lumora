import { Link } from "react-router-dom";
import { CookiePreferences } from "../components/CookieConsent";
import { projectContacts, PublicFooter, PublicHeader } from "../components/PublicLayout";
import { terms } from "./terms";

type PolicySection = { title: string; text: string };

const contactText = `Project contacts: ${projectContacts.map(({ name, email }) => `${name} (${email})`).join("; ")}.`;

const privacy: PolicySection[] = [
  { title: "Information we collect", text: "Lumora can store account, profile and internship activity information that users provide or generate while using the platform." },
  { title: "Account and authentication", text: "Account information can include your name, email, roles, account status, authentication settings, and the terms version and time accepted when you register. Lumora supports Google sign-in and native password authentication. Passwords are stored as hashes; authenticator settings are used when two-factor authentication is enabled." },
  { title: "Profiles and education", text: "Student profiles can include education, skills, interests, experience, certifications and contact details. Company and mentor profiles contain information relevant to their roles." },
  { title: "Resumes and documents", text: "Students may upload resumes for applications and analysis. Users can also upload documents or attachments where supported. Extracted resume details are kept separately from manually entered profile data." },
  { title: "Applications and internship records", text: "Lumora stores applications, allocations, tasks, submissions, attendance, evaluations, certificates, messages and notifications to support the internship workflow." },
  { title: "How information is used", text: "Information is used to provide accounts, manage applications and internships, support mentoring, generate certificates, communicate updates and calculate recommendations or progress." },
  { title: "How information is stored and shared", text: "Application records are stored in MongoDB. Authorized users involved in a workflow may access relevant records, such as a company reviewing an application or a mentor reviewing assigned work. Uploaded files use private storage and authorized download flows." },
  { title: "Third-party services", text: "The deployment may use Firebase Authentication for Google sign-in, Cloudinary for document storage, a MongoDB provider, Redis, Render hosting and an email provider. The project owner must confirm the providers in use and their privacy notices." },
  { title: "Security", text: "Lumora uses access controls and other security measures, but no service can guarantee absolute security. Users should protect their account and report suspected unauthorized access." },
  { title: "Retention", text: "Retention periods and deletion procedures must be confirmed by the project owner. Do not assume information is automatically deleted after an internship ends." },
  { title: "Your choices and rights", text: "You can update supported profile information in the application. The project owner must confirm applicable rights and the process for access, correction, account deletion and data deletion requests." },
  { title: "Contact", text: contactText },
];

const cookies: PolicySection[] = [
  { title: "How Lumora uses browser storage", text: "Lumora uses cookies and browser storage to support sign-in and remember preferences. This is separate from accepting the Terms and Conditions." },
  { title: "Authentication cookies", text: "The API uses the HttpOnly lumora_rt refresh cookie for session renewal. Its configured lifetime is seven days; it may end sooner when a session is invalidated. Secure and SameSite settings depend on deployment configuration." },
  { title: "Browser storage", text: "Lumora keeps its access token in memory and removes the legacy lumora_at local-storage entry when the application starts. The selected theme is stored under lumora_theme, and your cookie preference under lumora_cookie_preferences. Local storage remains until it is cleared or changed. Firebase may also use browser storage to support authentication; its exact storage depends on the Firebase configuration and browser." },
  { title: "Optional cookies", text: "No optional analytics or marketing trackers are configured in the application code reviewed for this policy. The project owner should verify the deployed services before publishing this policy." },
  { title: "Managing browser storage", text: "Essential storage is needed for the service. You can clear browser storage in your browser settings, which may sign you out and reset preferences." },
  { title: "Contact", text: contactText },
];

function PolicyLayout({ title, children, draft = true, sections }: {
  title: string;
  children: React.ReactNode;
  draft?: boolean;
  sections?: PolicySection[];
}) {
  return (
    <div className="public-site">
      <PublicHeader />
      <main className="policy-content">
        <div className="policy-heading">
          <p className="eyebrow">LUMORA POLICIES</p>
          <h1>{title}</h1>
          {draft && <p className="policy-draft">Draft - under review</p>}
        </div>
        <div className={sections ? "policy-layout" : "policy-layout policy-layout-single"}>
          {sections && <nav className="policy-index" aria-label="On this page">
            <p>ON THIS PAGE</p>
            <ol>
              {sections.map((section, index) => (
                <li key={section.title}><a href={`#policy-section-${index + 1}`}>{section.title}</a></li>
              ))}
            </ol>
          </nav>}
          <div className="policy-document">
            {children}
            <nav className="policy-related" aria-label="Related policies">
              <span>Related policies</span>
              <Link to="/terms">Terms and Conditions</Link>
              <Link to="/privacy">Privacy Policy</Link>
              <Link to="/cookies">Cookie Policy</Link>
            </nav>
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

export function PolicyPage({ kind }: { kind: "terms" | "privacy" | "cookies" }) {
  const sections = kind === "terms" ? terms : kind === "privacy" ? privacy : cookies;
  const title = kind === "terms" ? "Terms and Conditions" : kind === "privacy" ? "Privacy Policy" : "Cookie Policy";
  return (
    <PolicyLayout title={title} draft={kind !== "terms"} sections={sections}>
      {sections.map((section, index) => (
        <section className="policy-section" id={`policy-section-${index + 1}`} key={section.title}>
          <h2>{section.title}</h2>
          <p className={kind === "terms" ? "terms-text" : undefined}>{section.text}</p>
        </section>
      ))}
    </PolicyLayout>
  );
}

export function CookiePreferencesPage() {
  return <PolicyLayout title="Cookie preferences"><CookiePreferences /></PolicyLayout>;
}
