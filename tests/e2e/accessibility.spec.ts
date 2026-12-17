import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './fixtures';

for (const pageName of ['styles', 'animator', 'saved', 'setup', 'privacy', '404.html']) {
  test('WCAG A and AA automated checks on ' + pageName, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/' + pageName);
    await expect(page.locator('#btnDownloadDaemon')).toBeVisible();
    if (pageName !== '404.html') await expect(page.locator('.style-option')).toHaveCount(346);
    if (pageName === 'animator') {
      await page.locator('#themeToggle').click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    }
    await page.evaluate(() => document.fonts.ready);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    const issues = results.violations.map(v => ({
      id: v.id, count: v.nodes.length, first: v.nodes[0].target, message: v.nodes[0].failureSummary,
    }));
    expect(issues).toEqual([]);
  });
}
