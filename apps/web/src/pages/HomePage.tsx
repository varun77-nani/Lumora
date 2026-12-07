import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { LogoMark } from "../components/LogoMark";
import { ThemeToggle } from "../components/ThemeToggle";

const features = [
  {
    icon: "internships",
    title: "Find the right opportunity",
    description: "Explore internships and understand the role before you apply.",
  },
  {
    icon: "applications",
    title: "Keep every application clear",
    description: "See where each application stands and what needs your attention.",
  },
  {
    icon: "tasks",
    title: "Stay on top of the work",
    description: "Keep tasks, documents, and progress together throughout the placement.",
  },
] as const;

export function HomePage() {
  return (
    <main className="landing-page">
      <header className="landing-header">
        <a className="brand" href="/">
          <LogoMark />
          <span>Lumora</span>
        </a>
        <nav className="landing-nav" aria-label="Main navigation">
          <a href="#workspace">The workspace</a>
          <a href="#how-it-works">How it helps</a>
        </nav>
        <div className="landing-header-actions">
          <ThemeToggle />
          <Link className="landing-signin" to="/login">Sign in</Link>
          <Link className="button button-primary" to="/register">Create account</Link>
        </div>
      </header>

      <section className="landing-hero" id="workspace">
        <div className="landing-copy">
          <p className="landing-eyebrow"><span aria-hidden="true" /> Internship management, made clearer</p>
          <h1>Build experience. Find your direction.</h1>
          <p className="landing-description">
            Discover internships, connect with mentors, and keep your career journey moving.
          </p>
          <div className="landing-hero-actions">
            <Link className="button button-primary" to="/register">
              Get started <Icon name="arrow" />
            </Link>
            <Link className="button button-secondary" to="/login">Sign in</Link>
          </div>
          <p className="landing-audience">For students, hiring teams, and mentors.</p>
        </div>

        <div className="landing-preview" aria-label="Illustration of the Lumora workspace">
          <div className="preview-window">
            <div className="preview-topbar">
              <span className="preview-brand">
                <LogoMark className="preview-brand-mark" />
                Lumora
              </span>
              <span className="preview-context">Student workspace</span>
              <span className="preview-avatar" aria-hidden="true">S</span>
            </div>
            <div className="preview-layout">
              <aside className="preview-sidebar" aria-hidden="true">
                <span className="preview-nav-item active"><Icon name="overview" /> Overview</span>
                <span className="preview-nav-item"><Icon name="internships" /> Internships</span>
                <span className="preview-nav-item"><Icon name="applications" /> Applications</span>
                <span className="preview-nav-item"><Icon name="tasks" /> Tasks</span>
                <span className="preview-nav-item"><Icon name="documents" /> Documents</span>
              </aside>
              <div className="preview-main">
                <div className="preview-heading">
                  <div>
                    <span className="preview-overline">STUDENT WORKSPACE</span>
                    <h2>Your internship overview</h2>
                  </div>
                  <span className="preview-date">Overview</span>
                </div>
                <div className="preview-metrics">
                  <div><span>Total applications</span><strong>—</strong></div>
                  <div><span>In review</span><strong>—</strong></div>
                  <div><span>Approved</span><strong>—</strong></div>
                </div>
                <div className="preview-panel">
                  <div className="preview-panel-heading">
                    <div>
                      <strong>Recent applications</strong>
                    </div>
                    <span className="preview-panel-link">View all</span>
                  </div>
                  <p className="preview-empty">Your applications will appear here once you apply.</p>
                </div>
                <div className="preview-panel">
                  <div className="preview-panel-heading">
                    <strong>Upcoming tasks</strong>
                    <span className="preview-panel-link">Open tasks</span>
                  </div>
                  <p className="preview-empty">No upcoming tasks.</p>
                </div>
              </div>
            </div>
            <p className="preview-caption">A preview of the Lumora workspace</p>
          </div>
        </div>
      </section>

      <section className="landing-features" id="how-it-works">
        <div className="landing-section-heading">
          <p className="eyebrow">A better-organized internship journey</p>
          <h2>Less chasing details. More room to grow.</h2>
        </div>
        <div className="landing-feature-grid">
          {features.map((feature) => (
            <article className="landing-feature" key={feature.title}>
              <span className="landing-feature-icon"><Icon name={feature.icon} /></span>
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="landing-footer">
        <a className="brand" href="/">
          <LogoMark />
          <span>Lumora</span>
        </a>
        <span>One workspace for the internship journey.</span>
      </footer>
    </main>
  );
}
