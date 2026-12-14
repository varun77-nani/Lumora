import { Link } from "react-router-dom";
import { LogoMark } from "./LogoMark";
import { ThemeToggle } from "./ThemeToggle";

export const projectContacts = [
  { name: "Varun", email: "anumarivarun@gmail.com" },
  { name: "Dheeraj", email: "2310030444klhcse@gmail.com" },
];

export function PublicHeader() {
  return (
    <header className="public-header">
      <Link className="brand" to="/"><LogoMark /><span>Lumora</span></Link>
      <nav className="public-nav" aria-label="Main navigation">
        <Link to="/">Home</Link>
        <a href="/#about">About</a>
        <a href="/#features">Features</a>
        <a href="/#how-it-works">How it works</a>
        <a href="/#contact">Contact</a>
      </nav>
      <div className="public-actions">
        <ThemeToggle />
        <Link to="/login" className="public-login">Log in</Link>
        <Link to="/signup" className="button button-primary">Get started</Link>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="public-footer" id="contact">
      <div className="public-footer-inner">
        <div>
          <Link className="brand" to="/"><LogoMark /><span>Lumora</span></Link>
          <p>One workspace for the internship journey.</p>
        </div>
        <nav aria-label="Footer navigation">
          <a href="/#about">About</a>
          <a href="/#contact">Contact</a>
          <Link to="/login">Log in</Link>
          <Link to="/signup">Sign up</Link>
          <Link to="/terms">Terms and Conditions</Link>
          <Link to="/privacy">Privacy Policy</Link>
          <Link to="/cookies">Cookie Policy</Link>
          <Link to="/cookie-preferences">Cookie preferences</Link>
        </nav>
      </div>
      <div className="public-footer-bottom">
        <span>&copy; {new Date().getFullYear()} Lumora.</span>
        <span>
          Project contacts: {projectContacts.map((contact, index) => (
            <span key={contact.email}>
              {index > 0 && " | "}{contact.name}: <a href={`mailto:${contact.email}`}>{contact.email}</a>
            </span>
          ))}
        </span>
      </div>
    </footer>
  );
}
