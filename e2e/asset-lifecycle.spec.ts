 /**
 * E2E Tests — Asset Lifecycle: Generate → Publish → Unpublish
 *
 * Uses a real test account against the running dev server.
 * Tests run sequentially because each step depends on the previous.
 *
 * Test account: testovichtest320@gmail.com / test123
 */
import { test, expect, type Page, type BrowserContext } from "@playwright/test";

const TEST_EMAIL = "testovichtest320@gmail.com";
const TEST_PASSWORD = "test123";
const TEST_PROMPT = `E2E test asset ${Date.now()}`;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Signs in via the /auth/sign-in page and waits for redirect to /dashboard */
async function signIn(page: Page) {
  await page.goto("/auth/sign-in");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  // Wait for redirect to dashboard
  await page.waitForURL("**/dashboard", { timeout: 15_000 });
}

// ---------------------------------------------------------------------------
// Tests (serial — each depends on the previous)
// ---------------------------------------------------------------------------

test.describe.serial("Asset lifecycle: generate → publish → unpublish", () => {
  let authContext: BrowserContext;
  let authPage: Page;

  test.beforeAll(async ({ browser }) => {
    // Create a persistent authenticated context for all tests
    authContext = await browser.newContext();
    authPage = await authContext.newPage();
    await signIn(authPage);
  });

  test.afterAll(async () => {
    await authContext.close();
  });

  // -----------------------------------------------------------------------
  // 1. User able to generate new assets
  // -----------------------------------------------------------------------
  test("user can generate a new image asset", async () => {
    await authPage.goto("/generate/image");

    // Type the prompt
    const promptInput = authPage.getByPlaceholder(/describe your image/i);
    await promptInput.fill(TEST_PROMPT);

    // Click generate
    await authPage.getByRole("button", { name: /generate image/i }).click();

    // Wait for the progress bar to appear and then reach "Complete"
    await expect(authPage.getByText("Generating…")).toBeVisible({ timeout: 10_000 });

    // Wait for completion (up to 90 seconds for the generation)
    await expect(authPage.getByText("Complete")).toBeVisible({ timeout: 90_000 });

    // The "View in Dashboard" link should be visible
    await expect(authPage.getByRole("link", { name: /view in dashboard/i })).toBeVisible();
  });

  // -----------------------------------------------------------------------
  // 2. User can publish asset and unauthorized users can see it in gallery
  // -----------------------------------------------------------------------
  test("user can publish asset and unauthorized users can see it in gallery", async ({ browser }) => {
    // Navigate to dashboard
    await authPage.goto("/dashboard");

    // Find the specific card with our prompt (each card has class "group")
    const assetCard = authPage.locator(".group").filter({ hasText: TEST_PROMPT });
    const publishButton = assetCard.getByRole("button", { name: /publish to gallery/i });
    await publishButton.click();

    // Wait for the button to change to "Published"
    await expect(assetCard.getByRole("button", { name: /^published$/i })).toBeVisible({
      timeout: 30_000,
    });

    // Verify: an unauthorized user (new browser context, no cookies) can see it
    const anonContext = await browser.newContext();
    const anonPage = await anonContext.newPage();

    await anonPage.goto("/gallery");
    // Wait for gallery content to fully load, then reload to get fresh data
    await anonPage.waitForLoadState("networkidle");
    await anonPage.reload({ waitUntil: "networkidle" });

    // The prompt text should be visible in the public gallery
    await expect(anonPage.getByText(TEST_PROMPT)).toBeVisible({ timeout: 30_000 });

    await anonContext.close();
  });

  // -----------------------------------------------------------------------
  // 3. User can unpublish asset and other users no longer see it
  // -----------------------------------------------------------------------
  test("user can unpublish asset and it disappears from public gallery", async ({ browser }) => {
    // Navigate to dashboard
    await authPage.goto("/dashboard");

    // Find the specific card with our prompt
    const assetCard = authPage.locator(".group").filter({ hasText: TEST_PROMPT });
    const publishedButton = assetCard.getByRole("button", { name: /^published$/i });
    await publishedButton.click();

    // Wait for the button to change back to "Publish to Gallery"
    await expect(assetCard.getByRole("button", { name: /publish to gallery/i })).toBeVisible({
      timeout: 30_000
    });

    // Verify: an unauthorized user can NO LONGER see it in the gallery
    const anonContext = await browser.newContext();
    const anonPage = await anonContext.newPage();

    await anonPage.goto("/gallery");

    // Wait for the gallery to load
    await expect(
      anonPage.getByRole("heading", { name: /community creations/i })
    ).toBeVisible({ timeout: 15_000 });

    // Our prompt should NOT be in the gallery
    await expect(anonPage.getByText(TEST_PROMPT)).not.toBeVisible();

    await anonContext.close();
  });
});
