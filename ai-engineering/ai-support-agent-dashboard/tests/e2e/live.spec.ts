import { expect, type Page, test } from '@playwright/test';

async function signIn(page: Page, role: 'Supervisor' | 'Support agent') {
  await page.goto('/');
  await page.getByRole('button', { name: new RegExp(role) }).click();
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
}

test('overview shows KPIs, the trend chart and the action queue', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await signIn(page, 'Supervisor');
  await expect(page.locator('.kpi')).toHaveCount(6);
  await expect(page.getByText('Auto-resolved')).toBeVisible();
  await expect(page.getByRole('img', { name: /Daily conversations/ })).toBeVisible();
  await page.getByRole('button', { name: 'View as table' }).click();
  await expect(page.locator('table.data tbody tr')).toHaveCount(14);
  await page.getByRole('button', { name: 'Last 7 days' }).click();
  await expect(page.locator('table.data tbody tr')).toHaveCount(7);
  await expect(page.getByRole('heading', { name: 'Needs action' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('a refund requested in chat can be approved by a supervisor', async ({ page }) => {
  await signIn(page, 'Supervisor');
  await page.getByRole('link', { name: 'Try the agent' }).click();
  await page.getByRole('button', { name: 'Where is my order?' }).click();
  const reply = page.locator('.bubble.agent').last();
  await expect(reply).toContainText('recent orders');
  const delivered = (await reply.textContent())!.match(/(ORD-\d+) \(delivered/);
  expect(delivered, 'seeded first customer has a delivered order').not.toBeNull();
  await page.getByLabel('Message').fill(`${delivered![1]} arrived broken, I want a refund`);
  await page.getByRole('button', { name: 'Send' }).click();
  const outcome = page.locator('.bubble.agent').last();
  await expect(outcome).toContainText('sent a refund request');
  await expect(page.locator('.detail-head .badge')).toHaveText('Awaiting approval');

  await page.getByRole('link', { name: /Refund approvals/ }).click();
  const card = page.getByRole('article', { name: `Refund ${delivered![1]}` });
  await card.getByRole('button', { name: /^Approve \$/ }).click();
  await expect(page.getByRole('status')).toContainText(`Refund approved for ${delivered![1]}`);
});

test('support agents can review refunds but not approve them', async ({ page }) => {
  await signIn(page, 'Support agent');
  await page.getByRole('link', { name: /Refund approvals/ }).click();
  await expect(page.getByText('you can review requests but not decide them')).toBeVisible();
  const approve = page.getByRole('button', { name: /^Approve \$/ }).first();
  await expect(approve).toBeDisabled();
});

test('conversation detail shows the transcript and tool calls; filters work', async ({ page }) => {
  await signIn(page, 'Support agent');
  await page.getByRole('link', { name: 'Conversations' }).click();
  await page.getByRole('button', { name: 'With a person' }).click();
  await expect(page.locator('tbody tr').first()).toContainText('With a person');
  await page.locator('tbody tr').first().click();
  await expect(page.locator('.toolcard').first()).toBeVisible();
  await page.getByLabel(/Reply as/).fill('Thanks for waiting, looking into it now.');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('.bubble.human').last()).toContainText('looking into it now');
});
