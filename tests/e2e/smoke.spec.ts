import { expect, test } from "@playwright/test";

test("renders the Iter foundation", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle("Iter · Hear the movement");
  await expect(page.getByRole("heading", { name: "Find the note inside the movement." })).toBeVisible();
  await expect(page.getByLabel("Key")).toHaveValue("C");
  await expect(page.getByRole("radio", { name: /Thirds/ })).toBeChecked();
  await expect(page.getByRole("button", { name: /Start practice/ })).toBeVisible();
});

test("renders the non-audio practice shell without opening a microphone", async ({ page }) => {
  await page.goto("/practice?key=G&target=seventh");

  await expect(page).toHaveTitle("Practice · Iter");
  await expect(page.getByRole("heading", { name: "Find: Seventh" })).toBeVisible();
  await expect(page.getByText("Microphone access starts only when you choose Enable microphone.")).toBeVisible();
  await expect(page.getByText("Fretboard hidden")).toBeVisible();
  await expect(page.getByRole("button", { name: "Hear chord" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Recalibrate" })).toBeDisabled();
  await page.getByRole("button", { name: "Show hint" }).click();
  await expect(page.getByRole("img", { name: "Guitar fretboard hint" })).toBeVisible();
  await expect(page.getByText("All target positions")).toBeVisible();
});

test("keeps settings and privacy guidance available", async ({ page }) => {
  await page.goto("/settings");

  await expect(page.getByRole("heading", { name: "Make the signal feel like yours." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Choose a microphone" })).toBeVisible();
  await expect(page.getByText("No upload, recording, or raw-audio storage path exists.")).toBeVisible();
});

test("keeps start controls keyboard operable", async ({ page }) => {
  await page.goto("/");

  const sevenths = page.getByRole("radio", { name: /Sevenths/ });
  await sevenths.focus();
  await page.keyboard.press("Space");
  await expect(sevenths).toBeChecked();

  const settingsLink = page.getByRole("link", { name: "Open settings" });
  await settingsLink.focus();
  await expect(settingsLink).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/settings$/);
});

test("keeps critical practice UI inside a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/practice?key=C&target=third");

  await expect(page.getByRole("heading", { name: "Find: Third" })).toBeVisible();
  await page.getByRole("button", { name: "Show hint" }).click();
  await expect(page.getByRole("img", { name: "Guitar fretboard hint" })).toBeVisible();
  const hasPageOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(hasPageOverflow).toBe(false);
});

test("presents microphone denial as a closed scoring state", async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as Window & { __iterMicRequests?: number };
    state.__iterMicRequests = 0;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        enumerateDevices: async () => [],
        getUserMedia: async () => {
          state.__iterMicRequests = (state.__iterMicRequests ?? 0) + 1;
          throw new DOMException("Permission denied", "NotAllowedError");
        },
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: /Start practice/ }).click();
  await expect(page).toHaveURL(/\/practice\?/);
  await expect(page.getByText("Microphone access starts only when you choose Enable microphone.")).toBeVisible();
  const requestsBeforeEnable = await page.evaluate(
    () => (window as Window & { __iterMicRequests?: number }).__iterMicRequests ?? 0,
  );
  expect(requestsBeforeEnable).toBe(0);

  await page.getByRole("button", { name: "Enable microphone" }).click();

  await expect(page.getByRole("heading", { name: "Audio needs your attention." })).toBeVisible();
  await expect(page.getByText("Microphone permission was denied. Allow access and retry.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Resume audio" })).toBeVisible();
  const requestsAfterEnable = await page.evaluate(
    () => (window as Window & { __iterMicRequests?: number }).__iterMicRequests ?? 0,
  );
  expect(requestsAfterEnable).toBe(1);
});
