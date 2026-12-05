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
          <h1>Make the leap from learning to <span>doing.</span></h1>
          <p className="landing-description">
            Find opportunities, follow your applications, and stay organized
            through the internship—all in one shared workspace.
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
                    <span className="preview-overline">YOUR WORKSPACE</span>
                    <h2>Keep your next step in view</h2>
                  </div>
                  <span className="preview-date">Internship journey</span>
                </div>
                <div className="preview-progress" aria-label="Discover, apply, and grow">
                  <span className="preview-progress-step complete"><i /> Discover</span>
                  <span className="preview-progress-line" />
                  <span className="preview-progress-step current"><i /> Apply</span>
                  <span className="preview-progress-line" />
                  <span className="preview-progress-step"><i /> Grow</span>
                </div>
                <div className="preview-panel">
                  <div className="preview-panel-heading">
                    <div>
                      <span className="preview-overline">A CLEARER VIEW</span>
                      <strong>Everything in one place</strong>
                    </div>
                    <Icon name="arrow" />
                  </div>
                  <div className="preview-row">
                    <span className="preview-row-icon lavender"><Icon name="applications" /></span>
                    <span><strong>Applications</strong><small>Know what’s in progress</small></span>
                    <span className="preview-status">Track</span>
                  </div>
                  <div className="preview-row">
                    <span className="preview-row-icon green"><Icon name="tasks" /></span>
                    <span><strong>Tasks &amp; milestones</strong><small>Keep work moving forward</small></span>
                    <span className="preview-status">Plan</span>
                  </div>
                  <div className="preview-row">
                    <span className="preview-row-icon amber"><Icon name="documents" /></span>
                    <span><strong>Documents</strong><small>Keep important files close</small></span>
                    <span className="preview-status">Ready</span>
                  </div>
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
