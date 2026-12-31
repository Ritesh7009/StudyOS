export type ThemeMode = "dark" | "light" | "system";
export function resolveLightTheme(mode: string | null | undefined): boolean {
  if (mode === "light") return true;
  if (mode === "system") {
    return (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: light)").matches
    );
  }
  return false;
}

export function renderTheme(mode: string | null) {
  const isLight = resolveLightTheme(mode);
  document.documentElement.classList.toggle("light", isLight);
  const color = isLight ? "#FAFAFA" : "#0D0D10";
  document
    .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
    .forEach((m) => m.setAttribute("content", color));
  window.dispatchEvent(new Event("studyos:theme"));
}

export function observeTheme() {
  function currentMode() {
    try {
      return localStorage.getItem("theme");
    } catch {
      return document.documentElement.classList.contains("light") ? "light" : "dark";
    }
  }
  function onStorage(event: StorageEvent) {
    if (event.key === "theme" || event.key === null) renderTheme(currentMode());
  }
  const scheme = window.matchMedia("(prefers-color-scheme: light)");
  function onSchemeChange() {
    if (currentMode() === "system") renderTheme("system");
  }
  renderTheme(currentMode());
  window.addEventListener("storage", onStorage);
  scheme.addEventListener("change", onSchemeChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    scheme.removeEventListener("change", onSchemeChange);
  };
}
