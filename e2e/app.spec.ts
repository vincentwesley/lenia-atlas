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

test("hands: soup, clear, paint, erase and drop change the world", async ({ page }) => {
  await page.goto("/");
  await showWorld(page);
  await expect.poll(() => steps(page), SLOW).toBeGreaterThan(2);
  await page.getByRole("button", { name: "Pause" }).click();
  const world = page.locator("#world");

  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.locator("#view")).toHaveValue("world");
  await expect.poll(() => mass(page)).toBeLessThan(0.01);
  await expect(page.locator("#hands-msg")).toContainText("Cleared");

  // paint a stroke across the middle
  await page.getByRole("radio", { name: "Paint" }).check({ force: true });
  await showWorld(page);
  const b = (await world.boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.7, b.y + b.height * 0.5, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => mass(page)).toBeGreaterThan(5);
  const painted = await mass(page);

  // erase over the same stroke
  await page.getByRole("radio", { name: "Erase" }).check({ force: true });
  await page.locator("#brush").selectOption({ label: "Large" });
  await showWorld(page);
  const e = (await world.boundingBox())!;
  await page.mouse.move(e.x + e.width * 0.25, e.y + e.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(e.x + e.width * 0.75, e.y + e.height * 0.5, { steps: 12 });
  await page.mouse.up();
  await expect.poll(() => mass(page)).toBeLessThan(painted / 2);

  // drop two creatures (one by click, one by button) onto a clear dish
  await page.getByRole("button", { name: "Clear" }).click();
  await page.getByRole("radio", { name: "Drop" }).check({ force: true });
  await world.click({ position: { x: b.width * 0.25, y: b.height * 0.25 } });
  await expect.poll(() => mass(page)).toBeGreaterThan(30);
  const one = await mass(page);
  await page.getByRole("button", { name: "Drop one more" }).click();
  await expect.poll(() => mass(page)).toBeGreaterThan(one * 1.5);

  await page.getByRole("button", { name: "Random soup" }).click();
  await expect.poll(() => mass(page)).toBeGreaterThan(one);
  await page.getByRole("button", { name: "Play" }).click();
  // the world runs only while on screen
  await showWorld(page);
  const t0 = await steps(page);
  await expect.poll(() => steps(page), SLOW).toBeGreaterThan(t0);
});

test("record a clip saves a video of the world", async ({ page }) => {
  await page.goto("/");
  await showWorld(page);
  await expect.poll(() => steps(page), SLOW).toBeGreaterThan(2);
  const rec = page.getByRole("button", { name: "Record a clip" });
  test.skip(!(await rec.isVisible()), "this browser can't record a canvas");
  await rec.click();
  await expect(page.getByRole("button", { name: "Stop recording" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#hands-msg")).toContainText("Recording");
  await page.waitForTimeout(2500);
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Stop recording" }).click();
  expect((await dl).suggestedFilename()).toMatch(/^lenia-orbium-unicaudatus\.(webm|mp4)$/);
  await expect(page.locator("#hands-msg")).toContainText("Saved lenia-orbium-unicaudatus");
});

/** Counts warm (peach) and green pixels on the world canvas. */
const tones = (page: Page) =>
  page.locator("#world").evaluate((c) => {
    const src = c as HTMLCanvasElement;
    const out = document.createElement("canvas");
    out.width = src.width;
    out.height = src.height;
    const ctx = out.getContext("2d")!;
    ctx.drawImage(src, 0, 0);
    const d = ctx.getImageData(0, 0, out.width, out.height).data;
    let warm = 0;
    let green = 0;
    for (let i = 0; i < d.length; i += 4) {
      const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
      if (r > g + 30 && r > b + 30) warm++;
      else if (g > r + 40 && g > b + 20) green++;
    }
    return { warm, green, url: out.toDataURL() };
  });

test("inside view: the neighbourhood and growth of Orbium, and the step explainer", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await showWorld(page);
  await expect.poll(() => steps(page), SLOW).toBeGreaterThan(5);
  await page.getByRole("button", { name: "Pause" }).click();
  const cells = await tones(page);
  expect(cells.warm).toBe(0);
  await expect(page.locator("#show-note")).toBeHidden();

  // A gliding creature grows at its front and shrinks at its back.
  await page.locator("#show").selectOption("growth");
  await expect(page.locator("#show-note")).toContainText("growing");
  await expect.poll(async () => (await tones(page)).warm).toBeGreaterThan(50);
  const growth = await tones(page);
  expect(growth.green).toBeGreaterThan(50);

  await page.locator("#show").selectOption("potential");
  await expect(page.locator("#show-note")).toContainText("μ (0.15)");
  const potential = await tones(page);
  expect(potential.url).not.toBe(growth.url);
  expect(potential.url).not.toBe(cells.url);

  // The rule changes the inside view even while paused.
  await page.locator("#m-num").fill("0.2");
  await expect(page.locator("#show-note")).toContainText("μ (0.2)");
  await expect.poll(async () => (await tones(page)).url).not.toBe(potential.url);

  // The explainer's buttons switch the view.
  await page.getByText("How one step works").click();
  await page.getByRole("button", { name: "Show growth" }).click();
  await expect(page.locator("#show")).toHaveValue("growth");
  await page.getByRole("button", { name: "Show cells" }).click();
  await expect(page.locator("#show")).toHaveValue("cells");
  await expect(page.locator("#show-note")).toBeHidden();
  expect(errors).toEqual([]);
});

test("axe clean with the inside view and its explainer open", async ({ page }) => {
  await page.goto("/");
  await page.locator("#show").selectOption("growth");
  await page.getByText("How one step works").click();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
});

test("full screen shows the world alone; Space plays and pauses there", async ({ page }) => {
  await page.goto("/");
  await showWorld(page);
  await page.getByRole("button", { name: "Full screen" }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id), SLOW).toBe("world-box");
  await expect(page.locator("#world-box")).toBeFocused();
  const box = (await page.locator("#world").boundingBox())!;
  const vp = page.viewportSize()!;
  expect(Math.round(box.width)).toBe(Math.min(vp.width, vp.height));
  await page.keyboard.press("Space");
  await expect(page.locator("#play")).toHaveText("Play");
  await page.keyboard.press("Space");
  await expect(page.locator("#play")).toHaveText("Pause");
  await page.evaluate(() => document.exitFullscreen());
  await expect(page.getByRole("button", { name: "Full screen" })).toBeFocused();
  await expect(page.locator("#world-box")).not.toHaveAttribute("tabindex");
});
