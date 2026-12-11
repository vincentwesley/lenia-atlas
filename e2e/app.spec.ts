import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const SLOW = { timeout: 45_000 };
const steps = (page: Page) => page.locator("#world").evaluate((c) => Number((c as HTMLElement).dataset.steps ?? 0));
const mass = (page: Page) => page.locator("#world").evaluate((c) => Number((c as HTMLElement).dataset.mass ?? 0));

test("Orbium runs on the GPU by default", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("#species-name")).toHaveText("Orbium unicaudatus");
  await expect(page.locator("#world-msg")).toBeHidden();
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

for (const theme of ["dark", "light"] as const) {
  test(`axe clean (${theme})`, async ({ page }) => {
    await page.goto("/");
    if (theme === "light") await page.getByRole("button", { name: "Light theme" }).click();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  });
}
