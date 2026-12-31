import { test, expect } from "@playwright/test";
import { store, users } from "./local";

// Same opt-in as the popup onboarding tests. Only the Firebase popup helper
// comes from Google. Identities, Firestore and the deletion API are local.
if (process.env.TEST_GAPI === "1") {
  test("Google reauthentication deletes only the disposable emulator account", async ({ page, context }) => {
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      const local = url.hostname === "127.0.0.1";
      return local || url.origin === "https://apis.google.com" ? route.continue() : route.abort();
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/login");
    const email = "erase-" + crypto.randomUUID() + "@example.test";
    const button = (name: string) => page.getByRole("button", { name, exact: true }).first();
    const popup = page.waitForEvent("popup");
    await button("Continue with Google").click();
    const provider = await popup;
    await provider.waitForLoadState("load");
    await provider.getByRole("button", { name: /Add new account/i }).click();
    await provider.locator("#email-input").first().fill(email);
    await provider.locator("#sign-in").click();
    await button("Skip for now").click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const user = await users.getUserByEmail(email);
    expect(user.providerData[0].providerId).toBe("google.com");

    await page.goto("/settings");
    await page.getByRole("tab", { name: "Data & Privacy" }).click();
    await button("Delete account").click();
    const verify = page.waitForEvent("popup");
    await button("Verify and delete").click();
    const reauth = await verify;
    await reauth.waitForLoadState("load");
    await reauth.getByText(email, { exact: false }).first().click();
    await expect(page.getByRole("heading", { name: "Turn curiosity into curriculum." })).toBeVisible();
    expect((await store.doc("users/" + user.uid).get()).exists).toBe(false);
    await expect(users.getUser(user.uid)).rejects.toMatchObject({ code: "auth/user-not-found" });
  });
}
