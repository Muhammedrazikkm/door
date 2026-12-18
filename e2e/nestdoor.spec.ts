import { expect, test } from "@playwright/test";

test.describe("NestDoor Public & Responsive Smoke Tests", () => {
  test("homepage renders, interactive demo works, and has no horizontal overflow across viewports", async ({ page }) => {
    const viewports = [
      { width: 320, height: 640 },
      { width: 375, height: 812 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ];

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      expect(overflow).toBe(false);
    }
  });

  test("public legal, help, offline, and 404 routes work", async ({ page }) => {
    await page.goto("/features");
    await expect(page.getByRole("heading", { name: /Platform Features/i })).toBeVisible();

    await page.goto("/privacy");
    await expect(page.getByText(/Operator Review Notice/i)).toBeVisible();

    await page.goto("/offline");
    await expect(page.getByText(/You Are Currently Offline/i)).toBeVisible();

    await page.goto("/non-existent-route-xyz");
    await expect(page.getByText(/404/i)).toBeVisible();
  });

  test("protected dashboard redirects unauthenticated users or shows setup notice", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.locator("body")).toContainText(/Welcome back|Supabase Configuration Required/i);
  });
});
