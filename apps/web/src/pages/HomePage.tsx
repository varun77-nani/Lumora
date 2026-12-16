import { Link } from "react-router-dom";
import { useEffect } from "react";
import {
  ArrowRight, BarChart3, BriefcaseBusiness, CalendarCheck, CheckCircle2,
  CheckSquare, ClipboardCheck, FileCheck2, FileSearch, GraduationCap,
  ListChecks, Search, ShieldCheck, Users,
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

export function HomePage() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      document.querySelectorAll(".lumora-reveal").forEach((element) => element.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    document.querySelectorAll(".lumora-reveal").forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="public-site">
      <PublicHeader />
      <main>
        <section className="public-hero">
          <div>
            <p className="eyebrow public-hero-label">SMART INTERNSHIP MANAGEMENT PLATFORM</p>
            <h1>Build experience. <span>Find your direction.</span></h1>
            <p>Discover internships, connect with mentors, manage your work and track your career progress — all in one place with Lumora.</p>
            <div className="public-hero-actions">
              <Link className="button button-primary" to="/signup">Get started <ArrowRight aria-hidden="true" /></Link>
              <a className="button button-secondary" href="#about">Explore Lumora</a>
            </div>
          </div>
          <div className="public-hero-visual" aria-label="Lumora internship workspace">
            <img src="/lumora-student-workspace.jpg" alt="Student working at a modern internship workspace" />
            <div className="lumora-match-preview">
              <div className="lumora-match-heading"><span>Internship Match</span><strong>95% Match</strong></div>
              <div className="lumora-match-body">
                <span className="lumora-match-icon"><BriefcaseBusiness aria-hidden="true" /></span>
                <div><strong>Software Developer Intern</strong><p>Tech Company · Hyderabad</p></div>
              </div>
              <div className="lumora-match-meta"><span><Users aria-hidden="true" /> Remote</span><span><BarChart3 aria-hidden="true" /> 3 Months</span></div>
            </div>
          </div>
        </section>

        <section className="public-section public-why lumora-reveal" id="features">
          <div className="lumora-section-heading">
            <p className="eyebrow">WHY LUMORA?</p>
            <h2>Features</h2>
          </div>
          <p className="lumora-section-copy">Thoughtful tools for every stage, from your first application to your final milestone.</p>
          <div className="public-feature-grid">
            {features.map(({ icon: FeatureIcon, title, text }) => (
              <article className="public-feature" key={title}>
                <span className="public-feature-icon"><FeatureIcon aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="public-section public-how lumora-reveal" id="how-it-works">
          <p className="eyebrow">HOW IT WORKS</p>
          <h2>From your first step to real experience.</h2>
          <div className="lumora-workflow">
            {[
              { icon: Users, title: "Create Account", text: "Join Lumora and complete your profile." },
              { icon: Search, title: "Find or Post Internships", text: "Discover opportunities or publish open roles." },
              { icon: ClipboardCheck, title: "Collaborate and Work", text: "Apply, communicate and complete assigned tasks." },
              { icon: GraduationCap, title: "Track and Get Evaluated", text: "Track progress and receive mentor evaluations." },
            ].map(({ icon: StepIcon, title, text }, index) => (
              <article className="lumora-workflow-step" key={title}>
                <span className="lumora-workflow-icon"><StepIcon aria-hidden="true" /></span>
                {index < 3 && <span className="lumora-workflow-arrow" aria-hidden="true"><ArrowRight /></span>}
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="public-section public-roles lumora-reveal" id="roles">
          <h2>Built for Every Role</h2>
          <p className="public-section-intro">Designed for every part of the internship journey.</p>
          <div className="lumora-role-grid">
            {[
              { icon: GraduationCap, title: "Students", text: "Build your profile, find opportunities, submit work and earn certificates.", link: "Explore Student Tools", role: "student" },
              { icon: BriefcaseBusiness, title: "Companies", text: "Post internships, manage applications and evaluate candidate progress.", link: "Explore Company Tools", role: "company" },
              { icon: Users, title: "Mentors", text: "Guide students, assign tasks and provide timely feedback.", link: "Explore Mentor Tools", role: "mentor" },
              { icon: ShieldCheck, title: "Admins", text: "Manage users, approvals and platform operations with clarity.", link: "Explore Admin Tools", role: "admin" },
            ].map(({ icon: RoleIcon, title, text, link, role }) => (
              <article className="lumora-role-card" key={title}>
                <span className="lumora-role-icon"><RoleIcon aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{text}</p>
                <Link to={`/signup?role=${role}`}>{link} <ArrowRight aria-hidden="true" /></Link>
              </article>
            ))}
          </div>
        </section>

        <section className="public-section public-progress lumora-reveal" id="about">
          <div className="lumora-progress-copy">
            <p className="eyebrow">MY INTERNSHIP</p>
            <h2>Track Your Progress</h2>
            <p>Stay on top of every internship task, attendance record, submission and evaluation with one focused dashboard.</p>
          </div>
          <div className="lumora-progress-card">
            <div className="lumora-progress-ring"><strong>72%</strong></div>
            <div className="lumora-progress-list">
              <span><CheckCircle2 aria-hidden="true" /> Complete project setup</span>
              <span><CheckCircle2 aria-hidden="true" /> Internship tasks</span>
              <span><CheckCircle2 aria-hidden="true" /> Attendance tracker</span>
              <span><CheckCircle2 aria-hidden="true" /> Submit final report</span>
            </div>
          </div>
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