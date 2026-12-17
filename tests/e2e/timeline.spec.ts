import { type Locator, type Page } from '@playwright/test';
import { test, expect, openEditor, draft } from './fixtures';

async function duration(page: Page, value: string) {
  const input = page.getByRole('spinbutton', { name: /duration/i });
  await input.fill(value);
  await input.press('Enter');
}

async function bounds(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw Error('Expected visible control');
  return box;
}

test('changing duration, duplicating and moving a group survive undo, redo and reload', async ({ page }) => {
  const frames = await openEditor(page);
  await frames.nth(1).click();
  await duration(page, '300');
  await frames.nth(1).click();
  await frames.nth(2).click({ modifiers: ['Shift'] });
  await expect(page.locator('#frameDuration')).toHaveAttribute('placeholder', 'Mixed');
  await page.keyboard.press('Control+d');
  await expect(frames).toHaveCount(18);
  await expect(page.locator('#frames [aria-pressed=true]')).toHaveCount(2);
  const duplicated = await draft(page);
  await frames.nth(3).dragTo(frames.first(), { targetPosition: { x: 6, y: 12 } });
  await expect(frames.first()).toHaveAccessibleName('Frame 01 300ms');
  const moved = await draft(page);
  expect(moved).not.toEqual(duplicated);
  await page.keyboard.press('Control+z');
  await expect.poll(() => draft(page)).toEqual(duplicated);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(() => draft(page)).toEqual(moved);
  await page.reload();
  await expect(frames.first()).toHaveAccessibleName('Frame 01 300ms');
  await expect(frames).toHaveCount(18);
});

test('stepper, keyboard move and Apply to all respect timing bounds', async ({ page }) => {
  const frames = await openEditor(page);
  await duration(page, '51');
  await expect(page.locator('#timingNotice')).toContainText('restored');
  await expect(page.locator('#frameDuration')).toHaveValue('130');
  await duration(page, '50');
  await expect(page.locator('#shortenFrame')).toBeDisabled();
  await page.locator('#lengthenFrame').click();
  await page.getByRole('button', { name: 'Move selected frames later' }).click();
  await expect(frames.nth(1)).toHaveAccessibleName('Frame 02 60ms');
  await page.locator('#applyDuration').click();
  await expect(page.locator('#frames button span')).toHaveText(Array(16).fill('60ms'));
  await duration(page, '1000');
  await expect(page.locator('#lengthenFrame')).toBeDisabled();
});

test('Pan only works while frames overflow and resets when they fit again', async ({ page }) => {
  const frames = await openEditor(page);
  const pan = page.getByRole('button', { name: 'Pan', exact: true });
  await expect(pan).toBeEnabled();
  await frames.nth(6).click();
  await frames.last().click({ modifiers: ['Shift'] });
  await page.locator('#removeFrame').click();
  await expect(frames).toHaveCount(6);
  await expect(pan).toBeDisabled();

  await page.setViewportSize({ width: 390, height: 844 });
  await pan.click();
  await expect(pan).toHaveAttribute('aria-pressed', 'true');
  await page.setViewportSize({ width: 1440, height: 960 });
  await expect(pan).toBeDisabled();
  await expect(pan).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#frames')).not.toHaveClass(/pan-enabled/);
  await frames.nth(1).click();
  await expect(page.locator('#framePosition')).toHaveText('2 / 6');

  await duration(page, '1000');
  await page.locator('#applyDuration').click();
  await pan.click();
  await page.locator('#undoLoop').click();
  await expect(pan).toBeDisabled();
  await expect(pan).toHaveAttribute('aria-pressed', 'false');
});

test('dragging the ruler seeks, Pan scrolls, Escape cancels a drop without editing', async ({ page }) => {
  const frames = await openEditor(page);
  const strip = page.locator('#frames');
  await strip.scrollIntoViewIfNeeded();
  const before = await draft(page);
  const { x, y } = await bounds(strip);
  const third = await bounds(frames.nth(2));
  await page.mouse.move(x + 55, y + 10);
  await page.mouse.down();
  await page.mouse.move(third.x + 20, y + 10);
  await page.mouse.up();
  await expect(page.locator('#framePosition')).toHaveText('3 / 16');
  await page.mouse.move(third.x + 10, third.y + 15);
  await page.mouse.down();
  await page.mouse.move(x + 15, third.y + 15, { steps: 5 });
  await expect(strip.locator('[data-drop]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(strip.locator('[data-drop]')).toHaveCount(0);
  await page.locator('#panFrames').click();
  await frames.nth(3).dragTo(frames.first());
  expect(await strip.evaluate(e => e.scrollLeft)).toBeGreaterThan(100);
  expect(await draft(page)).toBe(before);
});

test('test mode protects the project and layer shortcuts only affect the active pane', async ({ page }) => {
  const frames = await openEditor(page);
  await page.locator('#addLayer').click();
  await page.keyboard.press('Backspace');
  await expect(page.locator('#layerCount')).toHaveText('1 / 4');
  await page.keyboard.press('Control+z');
  await expect(page.locator('#layerCount')).toHaveText('2 / 4');
  await page.locator('#addKeyTrack').click();
  await page.keyboard.press('a');
  await expect(frames).toHaveCount(2);
  await frames.first().click();
  await page.keyboard.press('Meta+d');
  await expect(frames).toHaveCount(3);
  await page.locator('#testReaction').click();
  const before = await draft(page);
  for (const key of ['a', 'Control+z', 'Delete', 'Backspace', 'Space']) await page.keyboard.press(key);
  expect(await draft(page)).toEqual(before);
  await page.keyboard.press('Escape');
  await expect(page.locator('#testReaction')).toHaveText('Test keys');
  await page.locator('#keyTracks button').first().click();
  await expect(frames).toHaveCount(16);
});

test('text entry and invalid JSON preserve the current timeline', async ({ page }) => {
  const frames = await openEditor(page);
  await page.locator('#animationName').fill('My draft');
  await page.locator('#animationName').press('Backspace');
  await expect(frames).toHaveCount(16);
  const before = await draft(page);
  await page.locator('#loopFile').setInputFiles({
    name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{"version":2,"layers":[]}'),
  });
  await expect(page.locator('#draftState')).toHaveText(/Invalid loop file/i);
  expect(await draft(page)).toEqual(before);
});

test('a touch drag reorders the frame including its duration', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const frames = await openEditor(page);
  await duration(page, '250');
  const first = await bounds(frames.first());
  const third = await bounds(frames.nth(2));
  const session = await page.context().newCDPSession(page);
  const point = (x: number) => ({ x, y: first.y + 20 });
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(first.x + 20)] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(third.x + 12)] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(frames.nth(1)).toHaveAccessibleName('Frame 02 250ms');
});
