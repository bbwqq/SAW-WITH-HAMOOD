const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const BUILD = '06.6-character-fast-load';
const GAME_URL = 'https://bbwqq.github.io/SAW-WITH-HAMOOD/';

function secondsFromClock(value) {
  const match = /^([0-9]{2}):([0-9]{2})$/.exec((value || '').trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
}

function verifyKeyAndCameraSource() {
  const source = fs.readFileSync('src/engine.js', 'utf8');
  assert(source.includes('function createHumanoidRig()'), '3D humanoid fallback rig is missing');
  assert(source.includes('function loadExternalCharacter'), 'High-detail GLB character loader is missing');
  assert(source.includes('military-male-01.glb') && source.includes('military-female-02.glb'), 'PBR male/female game character assets are missing');
  assert(source.includes('function buildGameAvatar()'), 'Third-person game avatar builder is missing');
  assert(source.includes("camera.lookAt(player.x-Math.sin(yaw)*.55"), 'Third-person follow camera is missing');
  assert(source.includes('new THREE.TorusGeometry(.105,.024,10,32)'), 'Antique key ring mesh is missing');
  assert(source.includes('metalness:.72,roughness:.43,map:rustTex,normalMap:metalNormal,roughnessMap:metalRough'), 'Key rust/metal PBR material is missing');
  assert(source.includes('let isCollected=false;'), 'Key collection guard is missing');
  assert(source.includes('isCollected=true;state.stageData.hasKey=true;keyHitbox.visible=false;keyGroup.visible=false;'), 'Key does not disable itself immediately on collection');
  assert(source.includes("interactables=interactables.filter(item=>item!==keyGroup)"), 'Collected key is not removed from interaction targets');
  assert(source.includes("toast('تم التقاط مفتاح الزنزانة')"), 'Key pickup notification is missing');
  assert(source.includes('state.interactionLocked'), 'Interaction debounce lock is missing');
  assert(source.includes('renderer?.setPixelRatio(ratio)'), 'Graphics pixel ratio is not applied');
  assert(source.includes('function pullLever(number,handle)'), 'Stage 2 lever puzzle is missing');
  assert(source.includes('const expected=[3,1,2][state.stageData.levers.length]'), 'Stage 2 difficulty sequence is missing');
  assert(source.includes("1:{name:'الزنزانة المغلقة',time:90"), 'Stage 1 timer difficulty is missing');
  return {humanoidRig:true,thirdPersonCamera:true,antiquePbrKey:true,keyDebounce:true,stageDifficulty:true};
}

(async () => {
  const output = 'test-output';
  fs.mkdirSync(output, { recursive: true });
  const staticChecks = verifyKeyAndCameraSource();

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
        unlocked: 4, completed: [1, 2, 3], codeOne: '417', codeThree: '583',
        scrap: 75, ownedItems: []
      }));
      localStorage.setItem('saw_with_hamood_loadout_v1', JSON.stringify({
        skin: 'prisoner', head: 'iron', cap: 'tactical', glasses: 'tactical',
        outfit: 'tactical', gloves: 'black', flashlight: 'warm', beamColor: 'warm', badge: 'none'
      }));
      localStorage.setItem('saw_with_hamood_selected_stage_v1', '1');
      localStorage.setItem('saw_intro_seen_v2', '0');
    });
  }

  async function exerciseGame(page, label, live) {
    const errors = [];
    const consoleDiagnostics = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error' || msg.type() === 'warning') consoleDiagnostics.push(msg.type() + ': ' + msg.text().slice(0, 220)); });
    page.on('requestfailed', req => { if (req.url().includes('codelove') || req.url().includes('three@0.164.1')) consoleDiagnostics.push('REQUEST: ' + req.url() + ' ' + (req.failure()?.errorText || 'failed')); });
    await prepare(page);

    let response;
    if (live) {
      for (let attempt = 0; attempt < 28; attempt++) {
        response = await page.goto(GAME_URL + '?smoke=' + Date.now() + '-' + attempt, {
          waitUntil: 'domcontentloaded', timeout: 60000
        });
        assert(response && response.ok(), 'Published site did not return HTTP 200');
        const build = await page.locator('meta[name="game-build"]').getAttribute('content').catch(() => null);
        if (build === BUILD) break;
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
      assert.equal(build, BUILD, 'Published site is not serving build ' + BUILD);
    }

    const canvas = page.locator('#view');
    await canvas.waitFor({ state: 'visible', timeout: 15000 });
    const canvasState = await canvas.evaluate(el => ({
      width: el.width, height: el.height,
      cssWidth: window.innerWidth,
      dpr: window.devicePixelRatio,
      webgl: Boolean(el.getContext('webgl2') || el.getContext('webgl'))
    }));
    assert(canvasState.width > 0 && canvasState.height > 0 && canvasState.webgl,
      label + ' did not create a valid WebGL canvas');

    if (await page.locator('#intro').evaluate(el => el.classList.contains('active'))) {
      await page.screenshot({ path: output + '/' + label + '-intro.png' });
      await page.locator('#enterLobby').click();
    }
    await page.waitForFunction(() => document.querySelector('#lobby')?.classList.contains('active'));
    await page.waitForFunction(() => ['high-detail','fallback'].includes(document.body.dataset.lobbyCharacter), null, {timeout:45000});
    assert.equal(await page.locator('body').getAttribute('data-lobby-character'),'high-detail',label + ' high-detail PBR lobby model failed to load: '+(await page.locator('body').getAttribute('data-lobby-character-error'))+' | '+consoleDiagnostics.join(' || '));
    const lobbyCharacterHeight=Number(await page.locator('body').getAttribute('data-lobby-character-height'));
    assert(lobbyCharacterHeight>=2.30&&lobbyCharacterHeight<=2.54,label+' lobby model was not framed at full height: '+lobbyCharacterHeight);
    const lobbyFeetY=Number(await page.locator('body').getAttribute('data-lobby-character-feet-y'));
    assert(Math.abs(lobbyFeetY)<=.02,label+' lobby character feet are not on the floor: '+lobbyFeetY);
    const lobbyCharacterZ=Number(await page.locator('body').getAttribute('data-lobby-character-z'));
    assert(Math.abs(lobbyCharacterZ-.55)<=.01,label+' lobby character is not in front of showroom set: '+lobbyCharacterZ);
    assert.equal(await page.locator('body').getAttribute('data-lobby-character-idle'),'ready',label+' lobby idle animation clip did not load');
    await page.waitForFunction(() => document.body.dataset.lobbyCharacterIdle === 'ready' && document.body.dataset.lobbyCharacterWalk === 'ready', null, {timeout:45000});
    assert.equal(await page.locator('body').getAttribute('data-lobby-character-walk'),'ready',label+' lobby walk animation clip did not load');

    assert.equal(await page.locator('.prep-profile').count(), 1, label + ' profile column missing');
    assert.equal(await page.locator('.prep-showroom').count(), 1, label + ' character showroom column missing');
    assert.equal(await page.locator('.wardrobe-panel').count(), 1, label + ' wardrobe column missing');
    assert.equal(await page.locator('.prep-bottom-bar').count(), 1, label + ' bottom action bar missing');
    assert.equal(await page.locator('.wardrobe-tab').count(), 5, label + ' should show five wardrobe tabs');
    assert.equal(await page.locator('.wardrobe-item[data-slot="flashlight"]').count(), 5, label + ' should show five flashlight colours');
    const optionHeight=await page.locator('.wardrobe-item').first().evaluate(el=>el.getBoundingClientRect().height);
    assert(optionHeight<=40,label+' wardrobe option rows are still too large: '+optionHeight+'px');
    assert.equal(await page.locator('.wardrobe-item[data-slot="cap"]').count(), 3, label + ' should show cap options');
    assert.equal(await page.locator('.wardrobe-item[data-slot="glasses"]').count(), 3, label + ' should show eyewear options');
    assert.equal(await page.locator('#avatarDrag').count(), 1, label + ' character rotation surface missing');
    assert.equal(await page.locator('#inventory').count(), 1, label + ' inventory HUD missing');
    assert.equal(await page.locator('.third-person-label').count(), 1, label + ' third-person HUD label missing');
    assert.equal(await page.locator('body').getAttribute('data-lobby-avatar'), 'ready', label + ' 3D lobby avatar not initialized');
    await page.screenshot({ path: output + '/' + label + '-prep-lobby.png' });

    // Rotate the actual 3D lobby character with mouse/touch-compatible pointer events.
    const avatar = page.locator('#avatarDrag');
    const avatarBox = await avatar.boundingBox();
    assert(avatarBox, label + ' avatar rotation surface has no layout box');
    await page.mouse.move(avatarBox.x + avatarBox.width * .45, avatarBox.y + avatarBox.height * .55);
    await page.mouse.down();
    await page.mouse.move(avatarBox.x + avatarBox.width * .68, avatarBox.y + avatarBox.height * .55, {steps:6});
    await page.mouse.up();
    const rotation = Number(await avatar.getAttribute('data-rotation'));
    assert(Number.isFinite(rotation) && Math.abs(rotation) > 0.01, label + ' lobby avatar did not rotate');

    // Equip a different skin, cap, eyewear, jacket, gloves and flashlight colour.
    await page.locator('.wardrobe-tab[data-tab="skin"]').click();
    await page.locator('.wardrobe-item[data-slot="skin"][data-value="operator"]').click();
    await page.locator('.wardrobe-tab[data-tab="head"]').click();
    await page.locator('.wardrobe-item[data-slot="cap"][data-value="black"]').click();
    await page.locator('.wardrobe-item[data-slot="glasses"][data-value="clear"]').click();
    await page.locator('.wardrobe-tab[data-tab="outfit"]').click();
    await page.locator('.wardrobe-item[data-slot="outfit"][data-value="work"]').click();
    await page.locator('.wardrobe-tab[data-tab="gloves"]').click();
    await page.locator('.wardrobe-item[data-slot="gloves"][data-value="brown"]').click();
    await page.locator('.wardrobe-tab[data-tab="accessories"]').click();
    await page.locator('.wardrobe-item[data-slot="flashlight"][data-value="red"]').click();

    const savedLoadout = await page.evaluate(() => JSON.parse(localStorage.getItem('saw_with_hamood_loadout_v1') || '{}'));
    assert.deepEqual(
      {skin:savedLoadout.skin,cap:savedLoadout.cap,glasses:savedLoadout.glasses,outfit:savedLoadout.outfit,gloves:savedLoadout.gloves,flashlight:savedLoadout.flashlight},
      {skin:'operator',cap:'black',glasses:'clear',outfit:'work',gloves:'brown',flashlight:'red'},
      label + ' wardrobe changes were not saved locally'
    );
    await page.screenshot({ path: output + '/' + label + '-wardrobe.png' });

    // Store, achievements and original settings remain connected.
    await page.locator('#store').click();
    await page.waitForFunction(() => document.querySelector('#storePanel')?.classList.contains('active'));
    await page.locator('.store-unlock[data-unlock="saw"]').click();
    assert.equal((await page.locator('.store-unlock[data-unlock="saw"]').textContent()).trim(),'تم الفتح',label + ' store badge unlock failed');
    await page.locator('#storeBack').click();

    await page.locator('#achievementsQuick').click();
    await page.waitForFunction(() => document.querySelector('#achievementsPanel')?.classList.contains('active'));
    assert.equal(await page.locator('.achievement-card.unlocked').count(),3,label + ' achievement progress missing');
    await page.locator('#achievementsBack').click();

    await page.locator('#settings').click();
    await page.waitForFunction(() => document.querySelector('#settingsPanel')?.classList.contains('active'));
    const graphicsQuality = await page.locator('#quality').inputValue();
    const renderDpr = Number(await page.locator('body').getAttribute('data-renderer-pixel-ratio'));
    assert.equal(graphicsQuality,'high',label + ' default graphics quality is not high');
    assert(renderDpr >= 1.5,label + ' high graphics setting did not apply high pixel ratio: ' + renderDpr);
    await page.locator('#settingsBack').click();

    await page.locator('#selectTest').click();
    await page.waitForFunction(() => document.querySelector('#stageSelect')?.classList.contains('active'));
    const stageCount = await page.locator('.stage-card').count();
    const unlockedCount = await page.locator('.stage-card:not([disabled])').count();
    assert.equal(stageCount,4,label + ' should display four stages');
    assert.equal(unlockedCount,4,label + ' should allow selecting all test-profile stages');
    await page.screenshot({ path: output + '/' + label + '-stage-select.png' });

    await page.locator('.stage-card:not([disabled])').first().click();
    await page.waitForFunction(() => document.querySelector('#lobby')?.classList.contains('active'));
    assert.equal((await page.locator('#selectedTestTitle').textContent()).trim(),'الزنزانة المغلقة',label + ' selected test label mismatch');
    await page.locator('#play').click();
    await page.waitForFunction(() => document.body.dataset.gamePhase === 'countdown' || document.body.dataset.gamePhase === 'playing', null, {timeout:12000});
    assert.equal(await page.locator('body').getAttribute('data-camera-mode'),'third-person',label + ' stage did not set third-person camera mode');
    assert.equal(await page.locator('body').getAttribute('data-game-avatar'),'ready',label + ' third-person game avatar not created');
    await page.waitForFunction(() => ['high-detail','fallback'].includes(document.body.dataset.gameCharacter), null, {timeout:25000});
    assert.equal(await page.locator('body').getAttribute('data-game-character'),'high-detail',label + ' high-detail PBR player model failed to load inside the stage');
    const gameCharacterHeight=Number(await page.locator('body').getAttribute('data-game-character-height'));
    assert(gameCharacterHeight>=1.90&&gameCharacterHeight<=2.06,label+' in-stage character height is outside the expected frame: '+gameCharacterHeight);
    const gameFeetY=Number(await page.locator('body').getAttribute('data-game-character-feet-y'));
    assert(Math.abs(gameFeetY)<=.02,label+' in-stage character feet are not on the floor: '+gameFeetY);
    assert.equal(await page.locator('body').getAttribute('data-game-character-idle'),'ready',label+' in-stage idle animation clip did not load');
    await page.waitForFunction(() => document.body.dataset.gameCharacterIdle === 'ready' && document.body.dataset.gameCharacterWalk === 'ready', null, {timeout:45000});
    assert.equal(await page.locator('body').getAttribute('data-game-character-walk'),'ready',label+' in-stage walk animation clip did not load');

    await page.screenshot({ path: output + '/' + label + '-stage-launch.png' });

    await page.waitForFunction(() => document.body.dataset.gamePhase === 'playing', null, {timeout:18000});
    await page.waitForFunction(() => document.body.dataset.playerPosition?.length > 0, null, {timeout:5000});
    const beforeMove = await page.locator('body').getAttribute('data-player-position');

    // Move with the on-screen mobile joystick and verify the player position follows.
    const joyBox = await page.locator('#joystick').boundingBox();
    assert(joyBox,label + ' mobile joystick is missing');
    const joyX=joyBox.x+joyBox.width/2,joyY=joyBox.y+joyBox.height/2;
    await page.mouse.move(joyX,joyY);
    await page.mouse.down();
    await page.mouse.move(joyX+18,joyY-18,{steps:4});
    await page.waitForTimeout(650);
    await page.mouse.up();
    const afterMove=await page.locator('body').getAttribute('data-player-position');
    assert(beforeMove!==afterMove,label + ' third-person character did not move with the joystick');
    const timer=secondsFromClock(await page.locator('#timer').textContent());
    assert(Number.isFinite(timer)&&timer>=75&&timer<=90,label + ' stage timer did not run: '+timer);
    await page.screenshot({ path: output + '/' + label + '-third-person-gameplay.png' });
    assert.deepEqual(errors,[],label + ' uncaught browser errors: '+errors.join(' | '));

    return {
      httpStatus:response.status(),build:live?BUILD:'local',canvas:canvasState,
      renderPixelRatio:renderDpr,quality:graphicsQuality,avatarRotation:rotation,
      wardrobeTabs:5,flashlightColours:5,stages:stageCount,unlockedStages:unlockedCount,
      cameraMode:'third-person',avatarPositionChanged:beforeMove!==afterMove,
      timerRemaining:timer,uncaughtErrors:errors.length,savedLoadout
    };
  }

  try {
    const localPage=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
    const localResult=await exerciseGame(localPage,'local',false);
    const livePage=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
    const liveResult=await exerciseGame(livePage,'published',true);
    console.log(JSON.stringify({result:'PASS',staticChecks,local:localResult,published:liveResult,screenshots:output},null,2));
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exit(1);});
