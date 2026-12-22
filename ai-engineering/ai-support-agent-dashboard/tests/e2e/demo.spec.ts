import { expect, test } from '@playwright/test';

test('static demo build runs the agent in the browser with no backend', async ({ page }) => {
  const apiCalls: string[] = [];
  page.on('request', (r) => r.url().includes('/api/') && apiCalls.push(r.url()));
  await page.goto('/');
  await expect(page.getByText('This static demo runs entirely in your browser.')).toBeVisible();
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Demo data, resets on reload')).toBeVisible();
  await expect(page.locator('.kpi')).toHaveCount(6);
  await page.getByRole('link', { name: 'Try the agent' }).click();
  await page.getByRole('button', { name: 'How long does shipping take?' }).click();
  await expect(page.locator('.bubble.agent').last()).toContainText('business days');
  expect(apiCalls).toEqual([]);
});
