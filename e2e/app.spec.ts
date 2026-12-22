import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const SLOW = { timeout: 45_000 };
const steps = (page: Page) => page.locator("#world").evaluate((c) => Number((c as HTMLElement).dataset.steps ?? 0));
// The simulation pauses while the world is off screen (below the atlas on a phone).
const showWorld = (page: Page) => page.locator("#world").scrollIntoViewIfNeeded();
const mass = (page: Page) => page.locator("#world").evaluate((c) => Number((c as HTMLElement).dataset.mass ?? 0));

test("Orbium runs on the GPU by default", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("#species-name")).toHaveText("Orbium unicaudatus");
  await expect(page.locator("#world-msg")).toBeHidden();
  await showWorld(page);
  await expect.poll(() => steps(page), SLOW).toBeGreaterThan(5);
  const m = await mass(page);
  expect(m).toBeGreaterThan(40);
  expect(m).toBeLessThan(120);
  expect(errors).toEqual([]);
  await expect(page.getByText("Made by")).toBeAttached();
});

test("sliders change the rule and the share link", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Centre mu value").fill("0.14");
  await page.getByLabel("Centre mu value").press("Enter");
  await expect(page).toHaveURL(/m=0\.14(&|$)/);
  await page.getByRole("button", { name: "Add ring" }).click();
  await expect(page.getByLabel("Ring 2 peak")).toBeVisible();
  await expect(page).toHaveURL(/b=1%2C1/);
  await page.getByLabel("Kernel core").selectOption({ label: "Exponential" });
  await expect(page).toHaveURL(/kn=2/);
});

test("a long slider drag on a browser that caps address updates keeps the page running and the link catches up", async ({ page }) => {
  // Safari throws after 100 replaceState calls in 30 s; this cap is smaller so the test is quick.
  await page.addInitScript(() => {
    const orig = history.replaceState.bind(history);
    const calls: number[] = [];
    history.replaceState = (...a: Parameters<History["replaceState"]>) => {
      const now = performance.now();
      while (calls.length && now - calls[0]! > 30_000) calls.shift();
      if (calls.length >= 20) throw new DOMException("Attempt to use history.replaceState() more than 20 times per 30 seconds", "SecurityError");
      calls.push(now);
      orig(...a);
    };
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await showWorld(page);
  await expect.poll(() => steps(page), SLOW).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Pause" }).click(); // keeps frames cheap on a software GPU
  // A few seconds of dragging: an input event every 60 ms, as a slider sends while the pointer moves. Ends on 0.158.
  await page.locator("#m").evaluate((el) => new Promise<void>((done) => {
    let i = 0;
    const tick = () => {
      (el as HTMLInputElement).value = (0.12 + (i % 20) * 0.002).toFixed(3);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      if (++i < 60) setTimeout(tick, 60); else done();
    };
    tick();
  }));
  await expect(page).toHaveURL(/m=0\.158(&|$)/, SLOW); // the frame loop still runs and writes the last value
  const before = await steps(page);
  await page.getByRole("button", { name: "Step" }).click();
  await expect.poll(() => steps(page), SLOW).toBeGreaterThan(before);
  expect(errors).toEqual([]);
});

test("a share link restores species and rule", async ({ page }) => {
  await page.goto("/#id=0&R=13&T=10&b=1&m=0.142&s=0.016&kn=1&gn=1");
  await expect(page.getByLabel("Centre mu value")).toHaveValue("0.142");
  await expect(page.getByLabel("Width sigma value")).toHaveValue("0.016");
  // A species outside the gallery loads from the catalogue.
  await page.goto("/#id=100");
  await expect(page.locator("#species-name")).not.toHaveText("Orbium unicaudatus", SLOW);
  await expect(page.locator("#species")).toHaveValue("100");
});

test("play, pause, step and reset", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Pause" }).click();
  await page.getByRole("button", { name: "Step" }).click();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.locator("#stat-time")).toHaveText("0.0");
});

test("the parameter map is clickable", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#map-legend li")).toHaveCount(6, SLOW);
  await expect(page.locator("#species optgroup")).not.toHaveCount(1, SLOW);
  const map = page.locator("#map");
  const box = (await map.boundingBox())!;
  // Top-left corner: tiny mu, large sigma, where no species lives.
  await map.click({ position: { x: 40, y: 40 } });
  await expect(page.locator("#map-readout")).toContainText("Trying");
  await expect(page).not.toHaveURL(/m=0\.15&/);
  // Keyboard: arrows move the cross, Enter loads the nearest species.
  await map.focus();
  await map.press("ArrowRight");
  await map.press("Enter");
  await expect(page.locator("#map-readout")).toContainText("Loaded");
  expect(box.width).toBeGreaterThan(200);
});

test("pointing the keyboard at a species shows its live preview", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#map-legend li")).toHaveCount(6, SLOW);
  const map = page.locator("#map");
  await map.focus();
  await map.press("ArrowRight");
  await expect(page.locator("#map-preview")).toBeVisible();
  await expect(page.locator("#preview-name")).not.toBeEmpty();
  await map.press("Escape");
  await expect(page.locator("#map-preview")).toBeHidden();
});

test("filters: legend toggles, search and specimen plates", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#map-legend li")).toHaveCount(6, SLOW);
  await expect(page.locator("#atlas-count")).toHaveText("548 species", SLOW);
  const orbi = page.locator("#map-legend button").first();
  await expect(orbi).toHaveAttribute("aria-pressed", "true");
  await orbi.click();
  await expect(orbi).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("#atlas-count")).toContainText(" of 548");
  await orbi.click();
  await expect(page.locator("#atlas-count")).toHaveText("548 species");

  await page.getByLabel("Find a species").fill("S1v");
  await page.getByLabel("Find a species").press("Enter");
  await expect(page.locator("#species-name")).toHaveText("Scutium valvatus");
  await page.getByLabel("Find a species").fill("");

  const plate = page.locator("#specimens .specimen").nth(2);
  const name = (await plate.locator(".specimen__name").textContent())!;
  await plate.click();
  await expect(page.locator("#species-name")).toHaveText(name);
  await expect(plate).toHaveAttribute("aria-current", "true");
});

test("the camera follows the creature", async ({ page }) => {
  await page.goto("/");
  const span = () => page.locator("#world").evaluate((c) => Number((c as HTMLElement).dataset.span ?? 0));
  await showWorld(page);
  await expect.poll(() => steps(page), SLOW).toBeGreaterThan(5);
  // The World stat reads like "256×256".
  const world = parseInt((await page.locator("#stat-world").textContent())!, 10);
  expect(world).toBeGreaterThan(0);
  await expect.poll(span).toBeLessThan(world);
  await page.getByLabel("View").selectOption("world");
  await expect.poll(span).toBe(world);
});

test("Mutate finds surviving creatures that load and share", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Software WebGL is slow; one run is enough.");
  test.setTimeout(180_000);
  await page.goto("/");
  await expect.poll(() => steps(page), SLOW).toBeGreaterThan(5);
  await page.getByRole("button", { name: "Pause" }).click();
  await page.getByLabel("Nudge").selectOption("small");
  await page.getByRole("button", { name: "Mutate", exact: true }).click();
  await expect(page.getByRole("button", { name: "Mutate", exact: true })).toBeVisible({ timeout: 150_000 });
  await expect(page.locator("#mutate-msg")).toContainText("survived");
  const first = page.locator("#mutants .mutant").first();
  await expect(first).toBeVisible();
  const before = page.url();
  await first.getByRole("button", { name: /^Load/ }).click();
  await expect(page.locator("#edited")).toBeVisible();
  await expect.poll(() => page.url()).not.toBe(before);
  await page.getByRole("button", { name: "Restore the catalogued rule" }).click();
  await expect(page.locator("#edited")).toBeHidden();
});

for (const theme of ["dark", "light"] as const) {
  test(`axe clean (${theme})`, async ({ page }) => {
    await page.goto("/");
    if (theme === "light") await page.getByRole("button", { name: "Light theme" }).click();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  });
}
