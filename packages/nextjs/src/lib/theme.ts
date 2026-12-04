export const THEME_STORAGE_KEY = "agro-theme";

export type AppTheme = "light" | "dark";

export function getResolvedTheme(): AppTheme {
  const explicit = document.documentElement.getAttribute("data-theme");
  if (explicit === "dark" || explicit === "light") {
    return explicit;
  }

  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function toggleTheme(): AppTheme {
  const next: AppTheme = getResolvedTheme() === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Storage can be unavailable in private contexts; the theme still applies.
  }

  return next;
}
