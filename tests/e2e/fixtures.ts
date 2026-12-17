import { test as base, expect, type Page } from '@playwright/test';

export const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
    // Never reach the user's tray service or an external network from a browser test.
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === baseURL || ['blob:', 'data:'].includes(url.protocol)) return route.continue();
      if (url.origin === 'http://127.0.0.1:8765') {
        return route.fulfill({ json: { state: 'idle' }, headers: { 'Access-Control-Allow-Origin': '*' } });
      }
      errors.push('Unexpected URL ' + url.origin);
      return route.abort();
    });
    await use(page);
    expect(errors).toEqual([]);
  },
});

export { expect };

export async function openEditor(page: Page) {
  await page.goto('/animator');
  await expect(page.locator('#framePosition')).toHaveText('1 / 16');
  return page.locator('#frames button');
}

export async function openTab(page: Page, name: string) {
  if (await page.locator('#btnMenu').isVisible()) await page.locator('#btnMenu').click();
  await page.locator('[data-tab="' + name + '"]').click();
  await expect(page.locator('#tab-' + name)).toBeVisible();
}

export function draft(page: Page) {
  return page.evaluate(() => localStorage.getItem('madctrl-loop-v1'));
}
