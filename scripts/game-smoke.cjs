const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--enable-webgl',
      '--use-gl=angle',
      '--use-angle=swiftshader'
    ]
  });

  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));

    await page.addInitScript(() => {
      localStorage.setItem('saw_with_hamood_settings_v2', JSON.stringify({
        music: 0, sfx: 0, voice: 0, sensitivity: 65, quality: 'medium'
      }));
    });

    const response = await page.goto('http://127.0.0.1:4173/', {
      waitUntil: 'domcontentloaded',
      timeout: 45000
    });
    assert(response && response.ok(), 'Game page did not return HTTP 200');

    await page.waitForFunction(() => {
      const intro = document.querySelector('#intro');
      const lobby = document.querySelector('#lobby');
      const error = document.querySelector('#loadError');
      return intro?.classList.contains('active') ||
        lobby?.classList.contains('active') ||
        (error && error.textContent.trim().length > 0);
    }, null, { timeout: 60000 });

    const loaderError = (await page.locator('#loadError').textContent()) || '';
    assert.equal(loaderError.trim(), '', 'Game loader reported: ' + loaderError);

    const canvas = page.locator('#view');
    await canvas.waitFor({ state: 'visible', timeout: 10000 });
    const canvasState = await canvas.evaluate(el => ({
      width: el.width,
      height: el.height,
      webgl: Boolean(el.getContext('webgl2') || el.getContext('webgl'))
    }));
    assert(canvasState.width > 0 && canvasState.height > 0, '3D canvas has no drawing size');
    assert(canvasState.webgl, 'WebGL context could not be created');

    if (await page.locator('#intro').evaluate(el => el.classList.contains('active'))) {
      await page.locator('#enterLobby').click();
    }
    await page.waitForFunction(() => document.querySelector('#lobby')?.classList.contains('active'));
    await page.locator('#play').click();
    await page.waitForFunction(() => document.querySelector('#stageSelect')?.classList.contains('active'));

    const stageCount = await page.locator('.stage-card').count();
    assert.equal(stageCount, 4, 'Expected four game stages');
    await page.locator('.stage-card:not([disabled])').first().click();
    await page.locator('#briefStart').click();
    await page.waitForFunction(() => document.querySelector('#gameUI')?.classList.contains('active'));
    await page.waitForFunction(() => {
      const value = document.querySelector('#timer')?.textContent?.trim();
      return value && value !== '01:30' && value !== '00:00';
    }, null, { timeout: 12000 });

    const timer = (await page.locator('#timer').textContent()).trim();
    assert.match(timer, /^01:2[0-9]$/, 'Stage timer did not count down: ' + timer);
    assert.deepEqual(pageErrors, [], 'Uncaught browser errors: ' + pageErrors.join(' | '));

    console.log(JSON.stringify({
      result: 'PASS',
      httpStatus: response.status(),
      canvas: canvasState,
      stages: stageCount,
      stageTimer: timer,
      uncaughtErrors: pageErrors.length
    }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
