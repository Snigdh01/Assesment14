import { expect, test } from '@playwright/test';

const PASSWORD = 'StreamSphere@2026';

async function signIn(page: import('@playwright/test').Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

test.describe('viewer playback journey', () => {
  test('signs in, opens a premium title and receives an authorized manifest', async ({ page }) => {
    await signIn(page, 'viewer@streamsphere.dev');

    await page.goto('/browse');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByRole('link', { name: /Orbital Drift/ }).first().click();

    await expect(page.getByRole('heading', { name: 'Orbital Drift' })).toBeVisible();
    await page.getByRole('link', { name: /Play|Resume/ }).first().click();

    await expect(page.getByRole('button', { name: /Authorize & play/ })).toBeVisible();
    await page.getByRole('button', { name: /Authorize & play/ }).click();

    await expect(page.getByText(/Authorized as/)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('heading', { name: 'Manifest preview' })).toBeVisible();
    await expect(page.getByText(/signed URL valid for 120s/)).toBeVisible();

    // Progress is synchronized by the sandbox player.
    await page.waitForTimeout(2_500);
    await expect(page.getByText(/Now playing|Paused/)).toBeVisible();
  });

  test('an anonymous visitor is redirected into the sign-in flow for playback', async ({ page }) => {
    await page.goto('/watch/orbital-drift');
    await expect(page.getByRole('heading', { name: 'Sign in to watch' })).toBeVisible();
    await page.getByRole('link', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe('studio journey', () => {
  test('an editor creates a draft and sees it in the admin catalogue', async ({ page }) => {
    await signIn(page, 'editor@streamsphere.dev');
    await page.goto('/admin/titles');

    const name = `E2E Draft ${Date.now()}`;
    await page.getByLabel('Name').fill(name);
    await page.getByRole('button', { name: 'Create draft' }).click();

    await expect(page.getByRole('status')).toContainText('Draft created');
    await expect(page.getByRole('link', { name })).toBeVisible();
    await expect(page.getByText('draft').first()).toBeVisible();
  });

  test('a viewer cannot use the studio', async ({ page }) => {
    await signIn(page, 'viewer@streamsphere.dev');
    await page.goto('/admin');
    await expect(page.getByRole('heading', { name: 'Studio access required' })).toBeVisible();
  });
});
