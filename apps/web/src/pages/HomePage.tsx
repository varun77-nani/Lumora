import { Link } from "react-router-dom";
import {
  ArrowRight, BarChart3, BriefcaseBusiness, CalendarCheck, CheckSquare, ClipboardCheck,
  FileCheck2, FileSearch, GraduationCap, ListChecks, Users,
} from "lucide-react";
import { PublicFooter, PublicHeader } from "../components/PublicLayout";

const features = [
  { icon: BriefcaseBusiness, title: "Internship discovery", text: "Explore available opportunities and filter by what matters to you." },
  { icon: FileCheck2, title: "Applications", text: "Apply and follow the progress of each application." },
  { icon: FileSearch, title: "Resume analysis", text: "Review the information extracted from your resume." },
  { icon: GraduationCap, title: "Internship matching", text: "Find recommendations based on your profile and resume." },
  { icon: Users, title: "Mentor guidance", text: "Stay connected with mentors during your internship." },
  { icon: ListChecks, title: "Task management", text: "Keep assigned work, submissions and feedback together." },
  { icon: CalendarCheck, title: "Attendance", text: "Record check-ins and review your attendance history." },
  { icon: ClipboardCheck, title: "Evaluations", text: "See feedback on your internship performance." },
  { icon: CheckSquare, title: "Certificates", text: "Access eligible internship completion certificates." },
  { icon: BarChart3, title: "Progress tracking", text: "See an overview of your internship activity." },
];

const steps = [
  "Students create their profiles.",
  "Students discover and apply for internships.",
  "Companies review applications.",
  "Mentors guide students.",
  "Students complete tasks and track progress.",
  "Companies and mentors evaluate performance.",
];

export function HomePage() {
  return (
    <div className="public-site">
      <PublicHeader />
      <main>
        <section className="public-hero">
          <div>
            <p className="eyebrow public-hero-label">YOUR INTERNSHIP WORKSPACE</p>
            <h1>Start building <span>what’s next.</span></h1>
            <p>Find the right opportunity, connect with mentors, and keep every step of your internship journey moving forward.</p>
            <div className="public-hero-actions">
              <Link className="button button-primary" to="/signup">Get started <ArrowRight aria-hidden="true" /></Link>
              <a className="button button-secondary" href="#about">Explore Lumora</a>
            </div>
            <p className="public-hero-audience"><Users size={16} aria-hidden="true" /> For students, companies and mentors</p>
          </div>
          <div className="public-preview" aria-label="Example of the Lumora workspace">
            <div className="public-preview-window">
              <div className="public-preview-topbar"><span className="public-preview-dots" aria-hidden="true"><i /><i /><i /></span><span>Lumora workspace</span></div>
              <div className="public-preview-content">
                <div className="public-preview-heading"><div><span>YOUR WORKSPACE</span><strong>A little more clarity, every day.</strong></div><span className="public-preview-badge">Overview</span></div>
                <div className="public-preview-row"><BriefcaseBusiness aria-hidden="true" /><div><strong>Opportunities</strong><span>Discover and apply for internships</span></div><ArrowRight aria-hidden="true" /></div>
                <div className="public-preview-row"><ListChecks aria-hidden="true" /><div><strong>Your work</strong><span>Manage tasks and feedback</span></div><ArrowRight aria-hidden="true" /></div>
                <div className="public-preview-row"><BarChart3 aria-hidden="true" /><div><strong>Progress</strong><span>Follow your internship journey</span></div><ArrowRight aria-hidden="true" /></div>
              </div>
            </div>
            <p className="public-preview-caption">An illustration of your Lumora workspace</p>
          </div>
        </section>
        <section className="public-section public-about" id="about">
          <p className="eyebrow">ABOUT LUMORA</p>
          <h2>A clearer way to manage internships</h2>
          <p>Lumora brings students, companies and mentors together, from finding an opportunity to tracking work and completing an internship.</p>
        </section>
        <section className="public-section" id="features">
          <p className="eyebrow">FEATURES</p>
          <h2>Everything you need to move forward.</h2>
          <p className="public-section-intro">Thoughtful tools for every stage, from your first application to your final milestone.</p>
          <div className="public-feature-grid">
            {features.map(({ icon: FeatureIcon, title, text }) => (
              <article className="public-feature" key={title}>
                <FeatureIcon size={20} aria-hidden="true" />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>
        
        <section className="public-section public-steps-section" id="how-it-works">
          <p className="eyebrow">HOW IT WORKS</p>
          <h2>From application to experience</h2>
          <ol className="public-steps">
            {steps.map((step, index) => <li key={step}><span>{index + 1}</span>{step}</li>)}
          </ol>
        </section>
        <section className="public-cta">
          <div>
            <p className="eyebrow">YOUR NEXT STEP</p>
            <h2>Make your next move with clarity.</h2>
            <p>Bring your internship journey together with Lumora.</p>
          </div>
          <Link className="button" to="/signup">Get started <ArrowRight aria-hidden="true" /></Link>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}