import { expect, test } from "@playwright/test";
import { engineReady, loadExample } from "./helpers";

test("hovering a graph shows the exact coordinates on the line and at a point", async ({ page }) => {
  await page.goto("/");
  await engineReady(page);
  await loadExample(page, "6");
  await page.goto("#/exp/6/analysis/Al");
  const svg = page.locator(".plot-surface svg").first();
  await expect(svg).toBeVisible({ timeout: 30_000 });
  const box = (await svg.boundingBox())!;
  // on the fit line, between points: crosshair readout with x and the line's y
  await svg.hover({ position: { x: box.width * 0.45, y: 30 } });
  const tip = page.locator(".plot-tip");
  await expect(tip).toContainText("x =");
  await expect(tip).toContainText("Al fit");
  if (process.env.SHOTS) await page.locator(".plot").first().screenshot({ path: `${process.env.SHOTS}/hover-line.png` });
  // on a data point: its exact (x, y)
  const dot = page.locator(".plot-surface svg circle[r='4.5']").nth(2);
  await dot.hover({ force: true });
  await expect(tip).toContainText(/x = \d.*ln\(A₀\/A\) = \d/);
  if (process.env.SHOTS) await page.locator(".plot").first().screenshot({ path: `${process.env.SHOTS}/hover-point.png` });
});
