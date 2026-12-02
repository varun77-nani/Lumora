import { Link } from "react-router-dom";

const roles = ["Student", "Company", "Mentor", "Admin"];

export function HomePage() {
  return (
    <main className="page">
      <header className="brand">
        <span className="brand-mark" aria-hidden="true">L</span>
        <span>Lumora</span>
      </header>
      <section className="hero">
        <p className="eyebrow">SMART INTERNSHIP MANAGEMENT</p>
        <h1>Illuminating the path from learning to earning.</h1>
        <p className="intro">
          One place for students, companies, and mentors to manage every step
          of an internship.
        </p>
        <div className="roles" aria-label="Lumora user roles">
          {roles.map((role) => <span className="role" key={role}>{role}</span>)}
        </div>
        <div className="hero-actions">
          <Link className="button button-primary" to="/register">Create account</Link>
          <Link className="button button-secondary" to="/login">Sign in</Link>
        </div>
      </section>
      <footer>Built for meaningful work experience.</footer>
    </main>
  );
}
