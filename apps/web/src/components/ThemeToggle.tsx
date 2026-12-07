import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { Moon, Sun } from "lucide-react";

type Theme = "light" | "dark";
const ThemeContext = createContext<{ theme: Theme; toggle: () => void } | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem("lumora_theme");
    return saved === "dark" ? "dark" : "light";
  });

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("lumora_theme", theme);
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, toggle: () => setTheme((current) => current === "light" ? "dark" : "light") }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function ThemeToggle() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("ThemeToggle must be used within ThemeProvider");
  const label = context.theme === "light" ? "Switch to dark mode" : "Switch to light mode";
  return (
    <button className="theme-toggle" type="button" onClick={context.toggle} aria-label={label} title={label}>
      {context.theme === "light"
        ? <Moon aria-hidden="true" strokeWidth={1.7} />
        : <Sun aria-hidden="true" strokeWidth={1.7} />}
      <span>{context.theme === "light" ? "Dark" : "Light"} mode</span>
    </button>
  );
}
