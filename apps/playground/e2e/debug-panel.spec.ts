import { expect, test } from "@playwright/test";

test("debug panel shows commands-only turns and confirmations", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto("/debug-preview.html");

  const panel = page.getByRole("region", { name: "Voice debug" });
  await expect(panel).toBeVisible();
  await expect(panel.locator(".lv-debug__record-state")).toContainText("2");
  await expect(panel.locator(".lv-debug__meta")).toContainText("commands only");
  await expect(panel.locator(".lv-debug__explain")).toContainText("No command phrase matched");
  await expect(panel.locator(".lv-debug__confirmations")).toHaveCount(0);
  await expect(panel.locator(".lv-debug__candidate")).toHaveCount(5);
  await expect(panel.locator(".lv-debug__timing > div")).toHaveCount(5);

  const wideOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(wideOverflow).toBe(false);

  await panel.locator(".lv-debug__history button", { hasText: "delete line 7" }).click();
  await expect(panel.locator(".lv-debug__confirmations")).toContainText("Delete the line?");
  await expect(panel.locator(".lv-debug__confirmations")).toContainText("yes");
  await expect(panel.locator(".lv-debug__adjust")).toContainText("priority 5");

  await panel.getByRole("button", { name: "Replay" }).click();
  await expect(panel.getByRole("button", { name: "Replay" })).toBeEnabled({ timeout: 10_000 });
  await expect(panel.locator(".lv-debug__error")).toHaveCount(0);
  await expect(panel.locator(".lv-debug__record-state")).toContainText("2");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  const narrowOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(narrowOverflow).toBe(false);
});
