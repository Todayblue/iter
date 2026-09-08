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
  await page.getByRole("button", { name: "Show Degree Map hint" }).click();
  await expect(page.getByText("Chord-tone map")).toBeVisible();
  await page.getByRole("button", { name: "Show Note Reveal hint" }).click();
  await expect(page.getByText("Any octave is correct.")).toBeVisible();
});

test("keeps settings and privacy guidance available", async ({ page }) => {
  await page.goto("/settings");

  await expect(page.getByRole("heading", { name: "Make the signal feel like yours." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Choose a microphone" })).toBeVisible();
  await expect(page.getByText("No upload, recording, or raw-audio storage path exists.")).toBeVisible();

  const modeGroup = page.getByRole("group", { name: "Default practice mode" });
  const classicTargetGroup = page.getByRole("group", { name: "Classic target" });
  await modeGroup.getByText("Guide Path", { exact: true }).click();
  await classicTargetGroup.getByText("Sevenths", { exact: true }).click();
  await expect(modeGroup.getByRole("radio", { name: "Guide Path" })).toBeChecked();
  await expect(classicTargetGroup.getByRole("radio", { name: "Sevenths" })).toBeChecked();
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

test("offers both fixed Guide Path choices and assistance presets", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Guide Path", { exact: true }).click();

  await expect(page.getByRole("radio", { name: /Start on 7th/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /Start on 3rd/ })).toBeVisible();
  await expect(page.getByLabel("Assistance")).toHaveValue("guided");
  await page.getByRole("radio", { name: /Start on 3rd/ }).check();
  await page.getByRole("button", { name: /Start practice/ }).click();
  await expect(page).toHaveURL(/mode=guide-path/);
  await expect(page).toHaveURL(/path=third/);
});

test("renders both fixed Guide Path sessions without opening a microphone", async ({ page }) => {
  for (const [path, label, target] of [
    ["seventh", "7 -> 3 -> 7", "7th"],
    ["third", "3 -> 7 -> 3", "3rd"],
  ] as const) {
    await page.goto(`/practice?key=C&mode=guide-path&path=${path}&assistance=ear`);

    await expect(page.getByRole("heading", { name: `Guide Path · ${label}` })).toBeVisible();
    await expect(page.getByRole("heading", { name: `Establish: ${target}` })).toBeVisible();
    await expect(page.getByLabel("Assistance")).toHaveValue("ear");
    await expect(page.getByText("Microphone access starts only when you choose Enable microphone.")).toBeVisible();
  }
});

test("keeps the documented anchor assistance baselines and Note Reveal manual", async ({ page }) => {
  for (const assistance of ["ear", "guided"] as const) {
    await page.goto(`/practice?key=C&mode=guide-path&path=seventh&assistance=${assistance}`);
    await expect(page.getByText("Fretboard hidden")).toBeVisible();
    await expect(page.getByRole("button", { name: /Show Position hint/ })).toBeVisible();
    await expect(page.locator(".note-reveal")).toHaveCount(0);
  }

  await page.goto("/practice?key=C&mode=guide-path&path=seventh&assistance=beginner");
  await expect(page.getByText("ii chord-tone map")).toBeVisible();
  await expect(page.getByRole("button", { name: /Show Note \+ octave hint/ })).toBeVisible();
  await expect(page.locator(".note-reveal")).toHaveCount(0);
});

test("renders the browser-safe Guide Path anchor shell without opening a microphone", async ({ page }) => {
  await page.goto("/practice?key=C&mode=guide-path&path=seventh&assistance=guided");

  await expect(page).toHaveTitle("Practice · Iter");
  await expect(page.getByRole("heading", { name: "Guide Path · 7 -> 3 -> 7" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Establish: 7th" })).toBeVisible();
  await expect(page.getByText("Fretboard hidden")).toBeVisible();
  await expect(page.getByRole("button", { name: "Hear transition" })).toBeDisabled();
  await expect(page.getByLabel("Assistance")).toHaveValue("guided");
  await page.getByRole("button", { name: /Show Position hint/ }).click();
  await expect(page.getByRole("img", { name: "Guitar fretboard hint" })).toBeVisible();
  await expect(page.getByText("Anchor positions")).toBeVisible();
});

test("shows Beginner's anchor degree map while keeping Note + octave manual", async ({ page }) => {
  await page.goto("/practice?key=C&mode=guide-path&path=seventh&assistance=beginner");

  await expect(page.getByText("ii chord-tone map")).toBeVisible();
  await expect(page.getByRole("button", { name: /Show Note \+ octave hint/ })).toBeVisible();
  await expect(page.locator(".note-reveal")).toHaveCount(0);
});

test("keeps feedback and audio status semantics polite and keyboard reachable", async ({ page }) => {
  await page.goto("/practice?key=C&target=third");

  const feedback = page.getByRole("status");
  await expect(feedback).toHaveAttribute("aria-live", "polite");
  await expect(feedback).toHaveAttribute("aria-atomic", "true");
  await expect(page.locator(".audio-pill")).toHaveAttribute("aria-live", "polite");

  const hintButton = page.getByRole("button", { name: "Show hint" });
  await hintButton.focus();
  await expect(hintButton).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("img", { name: "Guitar fretboard hint" })).toBeVisible();
});

test("keeps Guide Path setup controls native-keyboard operable and persistent", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Guide Path", { exact: true }).click();

  const thirdPath = page.getByRole("radio", { name: /Start on 3rd/ });
  await thirdPath.focus();
  await page.keyboard.press("Space");
  await expect(thirdPath).toBeChecked();

  const assistance = page.getByLabel("Assistance");
  await assistance.selectOption("beginner");
  await expect(assistance).toHaveValue("beginner");

  await page.getByLabel("Key").selectOption("A");
  await page.getByRole("button", { name: /Start practice/ }).click();
  await expect(page).toHaveURL(/key=A/);
  await expect(page).toHaveURL(/mode=guide-path/);
  await expect(page).toHaveURL(/path=third/);
  await expect(page).toHaveURL(/assistance=beginner/);

  await page.goto("/");
  await expect(page.getByLabel("Key")).toHaveValue("A");
  await expect(page.getByRole("radio", { name: "Guide Path" })).toBeChecked();
  await expect(page.getByRole("radio", { name: /Start on 3rd/ })).toBeChecked();
  await expect(page.getByLabel("Assistance")).toHaveValue("beginner");
});

test("migrates V1 preferences in the browser without opting into Guide Path", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => {
    localStorage.setItem("iter.preferences.v1", JSON.stringify({
      key: "Bb",
      targetFunction: "seventh",
      showHint: true,
      preferredInputId: "mic-2",
    }));
  });
  await page.reload();

  await expect(page.getByLabel("Key")).toHaveValue("Bb");
  await expect(page.getByRole("radio", { name: /Sevenths/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Guide Path" })).not.toBeChecked();
  const migrated = await page.evaluate(() => localStorage.getItem("iter.preferences.v2"));
  expect(migrated).toContain('"practiceMode":"sevenths"');
  expect(migrated).toContain('"preferredInputId":"mic-2"');
});

test("keeps the Guide Path shell inside phone and tablet viewports", async ({ page }) => {
  for (const [width, height] of [[390, 844], [768, 1024]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/practice?key=C&mode=guide-path&path=third&assistance=beginner");

    await expect(page.getByRole("heading", { name: "Guide Path · 3 -> 7 -> 3" })).toBeVisible();
    await expect(page.getByText("ii chord-tone map")).toBeVisible();
    const hasPageOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(hasPageOverflow, `${width}px viewport should not overflow`).toBe(false);
  }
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
