const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
  const output = 'test-output';
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader']
  });

  async function prepare(page) {
    await page.addInitScript(() => {
      localStorage.setItem('saw_with_hamood_settings_v2', JSON.stringify({
        music: 0, sfx: 0, voice: 0, sensitivity: 65, quality: 'high'
      }));
      localStorage.setItem('saw_with_hamood_progress_v2', JSON.stringify({
        unlocked: 4, completed: [1, 2, 3], codeOne: '417', codeThree: '583'
      }));
      localStorage.setItem('saw_intro_seen_v2', '0');
    });
  }

  async function exerciseGame(page, label, live) {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await prepare(page);

    let response;
    if (live) {
      for (let attempt = 0; attempt < 24; attempt++) {
        response = await page.goto('https://bbwqq.github.io/SAW-WITH-HAMOOD/?smoke=' + Date.now() + '-' + attempt, {
          waitUntil: 'domcontentloaded', timeout: 60000
        });
        assert(response && response.ok(), 'Published site did not return HTTP 200');
        const build = await page.locator('meta[name="game-build"]').getAttribute('content').catch(() => null);
        if (build === '04.1-prep-lobby-customization') break;
        await page.waitForTimeout(2500);
      }
    } else {
      response = await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded', timeout: 45000 });
    }

    assert(response && response.ok(), label + ' page did not return HTTP 200');
    await page.waitForFunction(() => {
      const intro = document.querySelector('#intro');
      const lobby = document.querySelector('#lobby');
      const error = document.querySelector('#loadError');
      return intro?.classList.contains('active') || lobby?.classList.contains('active') ||
        (error && error.textContent.trim().length > 0);
    }, null, { timeout: 60000 });

    const loaderError = ((await page.locator('#loadError').textContent()) || '').trim();
    assert.equal(loaderError, '', label + ' loader reported: ' + loaderError);
    if (live) {
      const build = await page.locator('meta[name="game-build"]').getAttribute('content');
      assert.equal(build, '04.1-prep-lobby-customization', 'Published site is not serving the new cinematic build');
    }

    const canvas = page.locator('#view');
    await canvas.waitFor({ state: 'visible', timeout: 15000 });
    const canvasState = await canvas.evaluate(el => ({
      width: el.width,
      height: el.height,
      webgl: Boolean(el.getContext('webgl2') || el.getContext('webgl'))
    }));
    assert(canvasState.width > 0 && canvasState.height > 0 && canvasState.webgl,
      label + ' did not create a valid WebGL canvas');

    if (await page.locator('#intro').evaluate(el => el.classList.contains('active'))) {
      await page.screenshot({ path: output + '/' + label + '-intro.png' });
      await page.locator('#enterLobby').click();
    }
    await page.waitForFunction(() => document.querySelector('#lobby')?.classList.contains('active'));
    assert.equal(await page.locator('.wardrobe-tab').count(), 5, label + ' should show five wardrobe tabs');
    assert.equal(await page.locator('.wardrobe-item[data-slot="flashlight"]').count(), 3, label + ' should show three flashlight options');
    await page.screenshot({ path: output + '/' + label + '-prep-lobby.png' });
    await page.locator('.wardrobe-tab[data-tab="skin"]').click();
    await page.locator('.wardrobe-item[data-slot="skin"][data-value="operator"]').click();
    await page.locator('.wardrobe-tab[data-tab="accessories"]').click();
    await page.locator('.wardrobe-item[data-slot="flashlight"][data-value="industrial"]').click();
    const savedLoadout = await page.evaluate(() => JSON.parse(localStorage.getItem('saw_with_hamood_loadout_v1') || '{}'));
    assert.equal(savedLoadout.skin, 'operator', label + ' skin was not saved locally');
    assert.equal(savedLoadout.flashlight, 'industrial', label + ' flashlight was not saved locally');
    await page.screenshot({ path: output + '/' + label + '-wardrobe.png' });
    await page.locator('#achievementsQuick').click();
    await page.waitForFunction(() => document.querySelector('#achievementsPanel')?.classList.contains('active'));
    assert.equal(await page.locator('.achievement-card.unlocked').count(), 3, label + ' achievement progress missing');
    await page.locator('#achievementsBack').click();


    await page.locator('#settings').click();
    await page.waitForFunction(() => document.querySelector('#settingsPanel')?.classList.contains('active'));
    const graphicsQuality = await page.locator('#quality').inputValue();
    assert.equal(graphicsQuality, 'high', label + ' default graphics quality is not high');
    await page.locator('#settingsBack').click();

    await page.locator('#selectTest').click();
    await page.waitForFunction(() => document.querySelector('#stageSelect')?.classList.contains('active'));
    const stageCount = await page.locator('.stage-card').count();
    const unlockedCount = await page.locator('.stage-card:not([disabled])').count();
    assert.equal(stageCount, 4, label + ' should display four stages');
    assert.equal(unlockedCount, 4, label + ' should allow selecting all stages in the test profile');
    await page.screenshot({ path: output + '/' + label + '-stage-select.png' });

    await page.locator('.stage-card:not([disabled])').first().click();
    await page.waitForFunction(() => document.querySelector('#lobby')?.classList.contains('active'));
    await page.locator('#play').click();
    await page.waitForFunction(() => document.querySelector('#modalRoot')?.classList.contains('active'));
    await page.screenshot({ path: output + '/' + label + '-stage-brief.png' });
    await page.locator('#briefStart').click();
    await page.waitForFunction(() => {
      const value = document.querySelector('#timer')?.textContent?.trim();
      return value && value !== '01:30' && value !== '00:00';
    }, null, { timeout: 15000 });

    const timer = (await page.locator('#timer').textContent()).trim();
    assert.match(timer, /^01:2[0-9]$/, label + ' first-stage timer did not count down: ' + timer);
    await page.screenshot({ path: output + '/' + label + '-gameplay.png' });
    assert.deepEqual(errors, [], label + ' uncaught browser errors: ' + errors.join(' | '));

    return { httpStatus: response.status(), build: live ? '04.1-prep-lobby-customization' : 'local', canvas: canvasState,
      quality: graphicsQuality, stages: stageCount, unlockedStages: unlockedCount, timer, uncaughtErrors: errors.length };
  }

  try {
    const localPage = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const localResult = await exerciseGame(localPage, 'local', false);
    const livePage = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const liveResult = await exerciseGame(livePage, 'published', true);

    console.log(JSON.stringify({ result: 'PASS', local: localResult, published: liveResult, screenshots: output }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
