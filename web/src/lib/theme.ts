import * as React from "react";

export type Theme = "dark" | "light";
const KEY = "helmsman.theme";

function read(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "light" || v === "dark") return v;
  } catch {
    /* storage can be blocked; fall through to the system setting */
  }
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

/** The theme on <html data-theme>. index.html sets it before first paint so there is no flash. */
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = React.useState<Theme>(read);
  React.useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  const toggle = React.useCallback(() => {
    setTheme((t) => {
      const next = t === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(KEY, next);
      } catch {
        /* a private window just does not remember it */
      }
      return next;
    });
  }, []);
  return [theme, toggle];
}
