const { test, expect } = require('@playwright/test');

async function openEngine(page) {
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));

  await page.goto('/?e2e=1', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#game')).toBeVisible();
  await expect(page.locator('#views canvas')).toBeVisible();
  await expect(page.locator('#move-stick')).toBeVisible();

  // Three.js is loaded from a CDN, so allow a little time for its module to start.
  await expect.poll(async () => page.locator('#views canvas').evaluate(canvas => {
    return canvas.width > 0 && canvas.height > 0;
  })).toBe(true);

  expect(pageErrors, 'The page should not throw uncaught JavaScript errors').toEqual([]);
}

test('engine starts and creates a rendered canvas', async ({ page }) => {
  await openEngine(page);
  const canvas = page.locator('#views canvas');
  const dimensions = await canvas.evaluate(el => ({
    width: el.width,
    height: el.height,
    rectWidth: el.getBoundingClientRect().width,
    rectHeight: el.getBoundingClientRect().height,
  }));

  expect(dimensions.width).toBeGreaterThan(0);
  expect(dimensions.height).toBeGreaterThan(0);
  expect(dimensions.rectWidth).toBeGreaterThan(0);
  expect(dimensions.rectHeight).toBeGreaterThan(0);
});

test('movement joystick responds and returns to center', async ({ page }) => {
  await openEngine(page);
  const stick = page.locator('#move-stick');
  const knob = page.locator('#stick-knob');
  const bounds = await stick.boundingBox();

  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;

  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  await page.mouse.move(centerX + 30, centerY - 15);
  await expect(knob).not.toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
  await page.mouse.up();
  await expect(knob).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
});

test('mobile-sized layout keeps the game and joystick on screen', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await openEngine(page);

  const stick = await page.locator('#move-stick').boundingBox();
  expect(stick.x).toBeGreaterThanOrEqual(0);
  expect(stick.y).toBeGreaterThanOrEqual(0);
  expect(stick.x + stick.width).toBeLessThanOrEqual(412);
  expect(stick.y + stick.height).toBeLessThanOrEqual(915);
});
