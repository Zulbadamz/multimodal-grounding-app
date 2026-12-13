import { expect, test } from "@playwright/test";
import { containRect, projectBox } from "../src/lib/projection";

test("projects [100,200,500,600] into a 500x500 container", () => {
  expect(projectBox([100, 200, 500, 600], containRect(1000, 1000, 500, 500))).toEqual([50, 100, 250, 300]);
});

test("accounts for letterboxing", () => {
  // 1000x500 image in a 500x500 element: painted 500x250, 125px bar above and below.
  expect(projectBox([0, 0, 1000, 1000], containRect(1000, 500, 500, 500))).toEqual([125, 0, 375, 500]);
});

test("streams boxes and keeps them aligned after resize", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 800; c.height = 400;
    c.getContext("2d")!.fillRect(0, 0, 800, 400);
    return c.toDataURL().split(",")[1];
  });
  await page.getByTestId("file").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await page.getByRole("button", { name: "Analyze" }).click();
  await expect(page.getByTestId("box")).toHaveCount(2);
  for (const width of [1400, 600]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(async () => {
      const img = (await page.getByAltText("Uploaded").boundingBox())!;
      const box = (await page.getByTestId("box").first().boundingBox())!;
      const r = containRect(800, 400, img.width, img.height);
      // bounding boxes include half the 2px stroke on each side in some engines
      expect(Math.abs(box.x - (img.x + r.x + 0.2 * r.width))).toBeLessThan(3);
      expect(Math.abs(box.y - (img.y + r.y + 0.1 * r.height))).toBeLessThan(3);
    }).toPass();
  }
  await page.screenshot({ path: "test-results/app.png", fullPage: true });
});
