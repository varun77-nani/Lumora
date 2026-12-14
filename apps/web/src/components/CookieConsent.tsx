import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

const storageKey = "lumora_cookie_preferences";
const preferenceEvent = "lumora-cookie-preferences";

function hasPreference(): boolean {
  try {
    return localStorage.getItem(storageKey) === "essential";
  } catch {
    return false;
  }
}

function savePreference(): boolean {
  try {
    localStorage.setItem(storageKey, "essential");
    window.dispatchEvent(new Event(preferenceEvent));
    return true;
  } catch {
    return false;
  }
}

export function CookieBanner() {
  const [saved, setSaved] = useState(hasPreference);
  const [error, setError] = useState(false);

  useEffect(() => {
    const update = () => setSaved(hasPreference());
    window.addEventListener(preferenceEvent, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(preferenceEvent, update);
      window.removeEventListener("storage", update);
    };
  }, []);

  function choose() {
    if (savePreference()) setSaved(true);
    else setError(true);
  }

  if (saved) return null;
  return (
    <aside className="cookie-banner" aria-label="Cookie choices">
      <div>
        <p>We use essential cookies to keep Lumora working and remember your preferences.</p>
        <p className="muted">No optional analytics or marketing cookies are currently configured.</p>
        <p className="cookie-policy-links">
          Read our <Link to="/cookies">Cookie Policy</Link> and <Link to="/privacy">Privacy Policy</Link>.
        </p>
        {error && <p className="error-message" role="alert">Your choice could not be saved in this browser.</p>}
      </div>
      <div className="cookie-actions">
        <button className="button button-primary" type="button" onClick={choose}>Accept all</button>
        <button className="button button-secondary" type="button" onClick={choose}>Reject optional cookies</button>
      </div>
    </aside>
  );
}

export function CookiePreferences() {
  const [message, setMessage] = useState("");

  return (
    <div className="cookie-preferences">
      <h2>Essential storage</h2>
      <p>Always active. This supports sign-in, security and your chosen theme.</p>
      <p>No optional analytics or marketing cookies are currently configured, so there are no optional settings to change.</p>
      <button className="button button-primary" type="button" onClick={() => {
        setMessage(savePreference() ? "Your preferences have been saved." : "Your preferences could not be saved in this browser.");
      }}>Save preferences</button>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
