import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { test, expect, openTab, openEditor, draft } from './fixtures';

for (const [width, height] of [[390, 844], [820, 960], [1024, 768], [1380, 920]]) {
  test('keyboard and dots stay anchored across tabs at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/styles');
    const preview = page.locator('#preview');
    await expect(preview).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const position = () => Promise.all([preview.boundingBox(), page.locator('#dotField').boundingBox()]);
    const initial = await position();
    for (const tab of ['animator', 'saved', 'styles']) {
      await openTab(page, tab);
      await expect.poll(position).toEqual(initial);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });
}

test('the palette accepts shorthand, rejects bad input and persists after reload', async ({ page }) => {
  await page.goto('/styles');
  await page.locator('[data-section=palette]').click();
  await page.locator('#pastePalette').click();
  const field = page.locator('#paletteInput');
  await field.fill('J, #fff');
  await field.press('Enter');
  await expect(page.locator('#pasteMessage')).toContainText('hex colours');
  await field.fill('#e23 #1122ff, 32ff14');
  await field.press('Enter');
  await expect(page.locator('#pasteBox')).toBeHidden();
  await page.reload();
  await expect(page.locator('#paletteCount')).toHaveValue('3');
  for (const [i, value] of ['#ee2233', '#1122ff', '#32ff14'].entries()) {
    await expect(page.locator('#pal' + i)).toHaveValue(value);
  }
});

test('save and reopen a custom trigger after history navigation', async ({ page }) => {
  await openEditor(page);
  await page.locator('#addKeyTrack').click();
  await page.keyboard.press('a');
  await page.locator('#saveLoopPreset').click();
  await page.locator('#savedPresetName').fill('My A track');
  await page.locator('#btnConfirmSavePreset').click();
  await page.locator('#newLoop').click();
  await openTab(page, 'saved');
  await page.reload();
  await expect(page.locator('#savedPresetList')).toContainText('1 key track');
  await page.getByRole('button', { name: 'Edit loop My A track' }).click();
  await expect(page.locator('#keyTracks')).toContainText('A');
  await page.goBack();
  await expect(page.locator('#tab-saved')).toBeVisible();
  await page.goForward();
  await expect(page.locator('#keyTracks')).toContainText('A');
  await expect(page.locator('#frames button')).toHaveCount(16);
});

test('tab visibility restores playing loops and honours manual pause', async ({ page }) => {
  await openEditor(page);
  const play = page.locator('#previewLoop');
  await play.click();
  const visibility = (hidden: boolean) => page.evaluate(value => {
    Object.defineProperty(document, 'hidden', { configurable: true, value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await visibility(true);
  const position = page.locator('#framePosition');
  const at = await position.innerText();
  await visibility(false);
  await expect(position).not.toHaveText(at);
  await play.click();
  const paused = await position.innerText();
  await visibility(true);
  await visibility(false);
  await expect(play).toHaveAttribute('aria-pressed','false');
  await expect(position).toHaveText(paused);
});

test('legacy links keep query and fragment, and existing onboard effects stay archived', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('madctrl-saved-v1', JSON.stringify([{
    id: 'old', name: 'Ribbon', tab: 'presets', effect: 7, brightnessPercent: 80, presetColor: '#ff6332', presetSpeed: 180,
  }])));
  await page.goto('/presets/?old=1#device');
  await expect(page).toHaveURL(/\/styles\?old=1#device$/);
  await expect(page.locator('#settings-device')).toBeVisible();
  await openTab(page, 'saved');
  const row = page.locator('#savedPresetList');
  await expect(row).toContainText('Archived');
  await expect(row.getByRole('link')).toHaveAttribute('href', 'https://hub.fgg.com.cn/');
  await expect(row.getByRole('button', { name: /Apply/ })).toHaveCount(0);
});

test('production download provides a matching daemon and the studio origin', async ({ page, baseURL }) => {
  const response = await page.goto('/styles');
  expect(response?.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  const pending = page.waitForEvent('download');
  await page.locator('#btnDownloadDaemon').click();
  const dl = await pending;
  const zip = unzipSync(readFileSync(await dl.path()));
  expect(strFromU8(zip['studio-url.txt'])).toBe((process.env.MADCTRL_STUDIO_URL?.replace(/\/$/, '') || baseURL) + '/');
  expect(strFromU8(zip['mad68d.py']).replaceAll('\r\n', '\n'))
    .toBe(readFileSync('background/mad68d.py', 'utf8').replaceAll('\r\n', '\n'));
});

test('import and removal of a GIF restores the preceding draft', async ({ page }) => {
  await openEditor(page);
  await page.locator('#newLoop').click();
  const previous = await draft(page);
  await page.locator('#gifFile').setInputFiles({
    name: 'white.gif', mimeType: 'image/gif',
    buffer: Buffer.from('R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs=', 'base64'),
  });
  await expect(page.locator('#removeGif')).toBeVisible();
  await page.reload();
  await page.locator('#removeGif').click();
  await expect.poll(() => draft(page)).toBe(previous);
});
