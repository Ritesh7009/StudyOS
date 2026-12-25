/** Browser-specific dynamic import failures, including Firefox's wording. */
export function isModuleLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /error loading dynamically imported module|failed to fetch dynamically imported module|importing a module script failed|loading (?:css )?chunk .+ failed|unable to preload css/i.test(message);
}

/** Check for a new app shell before reloading. Never clear drafts, auth, or user data. */
export async function reloadWorkspace(): Promise<void> {
  if ("serviceWorker" in navigator && navigator.onLine) {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        navigator.serviceWorker.getRegistration().then(registration => registration?.update()),
        new Promise<void>(resolve => { timeout = setTimeout(resolve, 2500); }),
      ]);
    } catch {
      // Reload is still useful if the update request fails.
    } finally {
      if (timeout !== undefined) clearTimeout(timeout);
    }
  }
  location.reload();
}
