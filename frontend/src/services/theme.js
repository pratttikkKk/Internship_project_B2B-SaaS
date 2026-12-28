const STORAGE_KEY = "tenantos-theme";
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");

/** "Light", "Dark" or "System", as chosen in Settings and stored in this browser. */
export const savedTheme = () => localStorage.getItem(STORAGE_KEY) || "Light";

function applySavedTheme() {
  const theme = savedTheme();
  const dark = theme === "System" ? systemDark.matches : theme === "Dark";
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
}

export function saveTheme(theme) {
  localStorage.setItem(STORAGE_KEY, theme);
  applySavedTheme();
}

/** Called once when the app starts, so every page has the theme and not only Settings. */
export function startTheme() {
  applySavedTheme();
  systemDark.addEventListener("change", applySavedTheme);
}
