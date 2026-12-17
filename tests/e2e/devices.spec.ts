import type { Page } from '@playwright/test';
import { expect, test, openEditor, draft } from './fixtures';

declare global {
  interface Window {
    mockKeyboard: { reports: number[][]; unplug: () => void };
  }
}

async function grantVirtualDevice(page: Page, type: 'v9' | 'unknown' | 'preview') {
  await page.addInitScript(model => {
    const reports: number[][] = [];
    const bus = new EventTarget();
    const device = Object.assign(new EventTarget(), {
      vendorId: model === 'preview' ? 0x0603 : 0x373b,
      productId: model === 'preview' ? 0x0208 : 0x1123,
      productName: model === 'preview' ? 'TK68' : 'Virtual MAD68',
      opened: false,
      collections: [{ usagePage: 0xff60, usage: 0x61 }],
      async open() { this.opened = true; },
      async close() { this.opened = false; },
      async sendReport(reportId: number, data: Uint8Array) {
        reports.push([...data]);
        if (data[0] !== 1 && data[0] !== 8) return;
        const reply = data.slice();
        reply[2] = data[0] === 1 ? model === 'v9' ? 9 : 8 : 2;
        reply[8] = 210;
        device.dispatchEvent(Object.assign(new Event('inputreport'), { reportId, data: new DataView(reply.buffer) }));
      },
    });
    Object.defineProperty(navigator, 'hid', { value: Object.assign(bus, {
      async getDevices() { return [device]; },
      async requestDevice() { return [device]; },
    }) });
    window.mockKeyboard = {
      reports, unplug: () => bus.dispatchEvent(Object.assign(new Event('disconnect'), { device })),
    };
  }, type);
}

test('opening the studio preserves the device until explicit play, unplug restores local editing', async ({ page }) => {
  await grantVirtualDevice(page, 'v9');
  await openEditor(page);
  const send = page.locator('#sendLoop');
  await expect(send).toBeEnabled();
  const writes = () => page.evaluate(() => window.mockKeyboard.reports.filter(bytes => bytes[0] === 7));
  expect(await writes()).toHaveLength(0);
  await page.locator('#copyFrame').click();
  const before = await draft(page);
  await send.click();
  await expect.poll(async () => (await writes()).filter(r => r[1] === 66).length).toBeGreaterThanOrEqual(9);
  await expect(page.locator('#timeline')).toHaveAttribute('inert', '');
  await page.evaluate(() => window.mockKeyboard.unplug());
  await expect(page.locator('#devicePrompt')).toBeVisible();
  await expect(send).toBeDisabled();
  await expect(page.locator('#timeline')).not.toHaveAttribute('inert');
  expect(await draft(page)).toEqual(before);
});

test('an unsupported protocol stays read-only', async ({ page }) => {
  await grantVirtualDevice(page, 'unknown');
  await page.goto('/styles');
  await expect(page.locator('#protoWarn')).toBeVisible();
  await expect(page.locator('#btnSave')).toBeDisabled();
  await expect(page.locator('#btnBackground')).toBeDisabled();
  expect(await page.evaluate(() => window.mockKeyboard.reports.filter(bytes => bytes[0] === 7))).toEqual([]);
});

test('TK68 preview selects the layout without sending device reports', async ({ page }) => {
  await grantVirtualDevice(page, 'preview');
  await page.goto('/styles');
  await expect(page.locator('#brandModel')).toContainText('TK68');
  await page.locator('.style-option').nth(2).click();
  await expect(page.locator('#btnSave')).toBeDisabled();
  expect(await page.evaluate(() => window.mockKeyboard.reports)).toEqual([]);
});

test('daemon handoff carries key timings and subsequent edits stay local', async ({ page }) => {
  await grantVirtualDevice(page, 'v9');
  const calls: Record<string, unknown>[] = [];
  await page.route('http://127.0.0.1:8765/**', async route => {
    const req = route.request();
    if (req.method() === 'POST' && req.url().endsWith('/config')) calls.push(req.postDataJSON());
    const config = calls.at(-1);
    await route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type' },
      json: {
        ok: true, kind: config?.kind, state: config ? 'running' : 'idle', style: config?.name, config,
        capabilities: ['animator-v1', 'animator-timing-v1', 'key-tracks-v1', 'lighting-depth-v1'],
      },
    });
  });
  await openEditor(page);
  await page.locator('#addKeyTrack').click();
  await page.keyboard.press('a');
  await page.locator('#lengthenFrame').click();
  await page.locator('#loopDepth').press('ArrowRight');
  await page.locator('#btnBackground').click();
  await expect(page.locator('#noticeTitle')).toHaveText('Running in background');
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({
    kind: 'animator', lightingDepth: 210, tracks: { '31': { durations: [190, 180] } },
  });
  await page.locator('#copyFrame').click();
  await expect(page.locator('#bgDirtyNotice')).toBeVisible();
  expect(calls).toHaveLength(1);
});
