import { expect, test, type Page } from "@playwright/test";
import type { LearningState } from "../../app/learning";

function defaultLearningState(overrides: Partial<LearningState> = {}): LearningState {
  const state: LearningState = {
    schemaVersion: 1,
    activeMilestone: "thirds",
    foundationsCompleted: false,
    placementCompleted: false,
    sessionNumber: 0,
    milestones: {
      thirds: { status: "active", introduced: false, needsReview: false, lastCheck: null },
      sevenths: { status: "upcoming", introduced: false, needsReview: false, lastCheck: null },
      "mixed-guide-tones": { status: "upcoming", introduced: false, needsReview: false, lastCheck: null },
      "guide-7-3-7": { status: "upcoming", introduced: false, needsReview: false, lastCheck: null },
      "guide-3-7-3": { status: "upcoming", introduced: false, needsReview: false, lastCheck: null },
      "mixed-guide-path": { status: "upcoming", introduced: false, needsReview: false, lastCheck: null },
    },
    suggestedSkillCheck: null,
    activeSession: null,
  };
  return { ...state, ...overrides };
}

async function seedLearningState(page: Page, state: LearningState): Promise<void> {
  await page.goto("/");
  await page.evaluate((serialized) => localStorage.setItem("iter.learning.v1", serialized), JSON.stringify(state));
}

test("makes Beginner Practice Path primary while preserving Free Practice", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Continue Practice" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Start guided practice/ })).toBeVisible();
  await expect(page.getByText("Free Practice", { exact: true })).toBeVisible();

  const guided = page.getByRole("link", { name: /Start guided practice/ });
  await guided.focus();
  await expect(guided).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByRole("heading", { name: "Find 3rds" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Find 3rds" })).toBeFocused();
  await expect(page.locator(".learning-progress-line")).toHaveAttribute("aria-live", "polite");
});

test("moves deterministically from Learn into Practice", async ({ page }) => {
  await page.goto("/learn");
  await expect(page.locator(".learning-progress-line strong")).toHaveText("Learn");
  await expect(page.getByText("Target 1 of 2")).toBeVisible();

  await page.getByRole("button", { name: "Skip this target" }).click();
  await page.getByRole("button", { name: "Skip this target" }).click();

  await expect(page.locator(".learning-progress-line strong")).toHaveText("Practice");
  await expect(page.getByText("Target 1 of 8")).toBeVisible();
});

test("restarts an atomic Check and persists honest continue-anyway state", async ({ page }) => {
  const base = defaultLearningState();
  const now = Date.now();
  await seedLearningState(page, {
    ...base,
    activeSession: {
      planId: "guided-1-thirds",
      kind: "guided",
      sessionNumber: 1,
      milestoneId: "thirds",
      startedAt: now - 1_000,
      updatedAt: now,
      blockIndex: 2,
      blockKind: "check",
      targetIndex: 3,
      completedInBlock: 2,
      presentedInBlock: 3,
      needsReviewMilestones: [],
    },
  });
  await page.goto("/learn");

  await expect(page.locator(".learning-progress-line strong")).toHaveText("Check");
  await expect(page.getByText("Target 1 of 5")).toBeVisible();
  for (let count = 0; count < 5; count += 1) {
    await page.getByRole("button", { name: "Skip this target" }).click();
  }

  await expect(page.getByRole("heading", { name: /Not ready yet · 0\/5 independent/ })).toBeVisible();
  await page.getByRole("button", { name: "Continue anyway" }).click();
  await expect(page.getByRole("heading", { name: "Practice complete · continuing" })).toBeVisible();
  await expect(page.getByText(/Needs work: 3rds/)).toBeVisible();

  const saved = await page.evaluate(() => localStorage.getItem("iter.learning.v1"));
  expect(saved).not.toBeNull();
  const parsed = JSON.parse(saved ?? "{}") as LearningState;
  expect(parsed.milestones.thirds.status).toBe("continued-anyway");
  expect(parsed.activeMilestone).toBe("sevenths");
  expect(saved).not.toMatch(/rawAudio|frequencyStream|rawMidi|wrongNote|attemptHistory/i);

  await page.getByRole("button", { name: "Done for today" }).click();
  await expect(page.getByText("Find 7ths", { exact: true })).toBeVisible();
});

test("re-placement stops at the first uncertain skill and does not overwrite saved progress without consent", async ({ page }) => {
  const base = defaultLearningState();
  const existing: LearningState = {
    ...base,
    activeMilestone: "sevenths",
    sessionNumber: 3,
    milestones: {
      ...base.milestones,
      thirds: { status: "completed", introduced: true, needsReview: false, lastCheck: { independent: 4, assisted: 1, skipped: 0, completed: 5, firstTry: 4, total: 5 } },
      sevenths: { status: "active", introduced: true, needsReview: false, lastCheck: null },
    },
  };
  await seedLearningState(page, existing);
  await page.goto("/learn?placement=1");

  await expect(page.getByRole("heading", { name: "Find your starting point." })).toBeVisible();
  await expect(page.locator(".learning-progress-line strong")).toHaveText("Skill check · 3rds");
  for (let count = 0; count < 3; count += 1) {
    await page.getByRole("button", { name: "Skip this target" }).click();
  }
  await expect(page.getByRole("heading", { name: "Recommended start · Find 3rds" })).toBeVisible();
  await page.getByRole("button", { name: "Keep current progress" }).click();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("iter.learning.v1") ?? "{}") as LearningState);
  expect(saved.activeMilestone).toBe("sevenths");
  expect(saved.milestones.thirds.status).toBe("completed");
});

test("routes a persisted Free Practice recommendation to the corresponding Skill Check", async ({ page }) => {
  await seedLearningState(page, defaultLearningState({ suggestedSkillCheck: "thirds" }));
  await page.goto("/practice?key=C&mode=thirds&target=third&path=seventh&assistance=ear");

  await expect(page.getByText("This skill is looking solid.")).toBeVisible();
  await page.getByRole("link", { name: "Take Skill Check" }).click();
  await expect(page).toHaveURL(/\/learn\?placement=1&skill=thirds$/);
  await expect(page.locator(".learning-progress-line strong")).toHaveText("Skill check · 3rds");
});

test("resumes a targeted Skill Check from Home with placement context", async ({ page }) => {
  const base = defaultLearningState();
  const now = Date.now();
  await seedLearningState(page, {
    ...base,
    activeSession: {
      planId: "skill-check-1-thirds",
      kind: "placement",
      sessionNumber: 1,
      milestoneId: "thirds",
      startedAt: now,
      updatedAt: now,
      blockIndex: 0,
      blockKind: "placement-check",
      targetIndex: 2,
      completedInBlock: 2,
      presentedInBlock: 2,
      needsReviewMilestones: [],
    },
  });
  await page.goto("/");

  const resume = page.getByRole("link", { name: /Continue session/ });
  await expect(resume).toHaveAttribute("href", "/learn?placement=1&skill=thirds");
  await resume.click();
  await expect(page).toHaveURL(/\/learn\?placement=1&skill=thirds$/);
  await expect(page.locator(".learning-progress-line strong")).toHaveText("Skill check · 3rds");
  await expect(page.getByText("Target 1 of 3")).toBeVisible();
});

test("expires stale active sessions without erasing durable milestone progress", async ({ page }) => {
  const base = defaultLearningState();
  const stale: LearningState = {
    ...base,
    activeSession: {
      planId: "guided-1-thirds",
      kind: "guided",
      sessionNumber: 1,
      milestoneId: "thirds",
      startedAt: 1,
      updatedAt: 1,
      blockIndex: 2,
      blockKind: "practice",
      targetIndex: 4,
      completedInBlock: 3,
      presentedInBlock: 4,
      needsReviewMilestones: [],
    },
  };
  await seedLearningState(page, stale);
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Continue Practice" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Start guided practice/ })).toBeVisible();
  await expect(page.getByText("Find 3rds", { exact: true })).toBeVisible();
});

test("shows Review Foundations after graduation without reopening milestone progression", async ({ page }) => {
  const base = defaultLearningState();
  const completedMilestones = Object.fromEntries(
    Object.entries(base.milestones).map(([id, progress]) => [id, { ...progress, status: "completed", introduced: true }]),
  ) as LearningState["milestones"];
  await seedLearningState(page, {
    ...base,
    activeMilestone: null,
    foundationsCompleted: true,
    milestones: completedMilestones,
  });
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Review Foundations" })).toBeVisible();
  const review = page.getByRole("link", { name: /Review foundations/ });
  await expect(review).toBeVisible();
  await review.click();
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByRole("heading", { name: "Review your foundations." })).toBeVisible();
  await expect(page.locator(".learning-progress-line strong")).toHaveText("Review foundations");
});

test("keeps guided UI responsive and honors reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [width, height] of [[390, 844], [768, 1024]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/learn");
    await expect(page.getByRole("heading", { name: "Find 3rds" })).toBeVisible();
    const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(hasOverflow, `${width}px guided viewport should not overflow`).toBe(false);
    await expect(page.locator(".learning-target")).toHaveCSS("animation-name", "none");
  }
});
