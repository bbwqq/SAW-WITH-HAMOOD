const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
 const errors=[];
 try{
  const page=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:4173/',{waitUntil:'domcontentloaded',timeout:45000});
  await page.waitForFunction(()=>document.querySelector('#intro')?.classList.contains('active')||document.querySelector('#loadPercent')?.textContent?.includes('تعذر'),null,{timeout:20000});
  assert.equal(await page.locator('#intro').evaluate(e=>e.classList.contains('active')),true,'intro splash did not appear');
  assert.equal(await page.title(),'THE BLACK NIGHT');
  await page.locator('#enterLobby').click();
  await page.waitForFunction(()=>document.querySelector('#lobby')?.classList.contains('active'));
  assert.equal(await page.locator('.stage-choice').count(),6);
  assert.equal(await page.locator('.character-choice').count(),4);
  assert.doesNotMatch(await page.locator('#networkStatus').textContent(),/OFFLINE PREVIEW/);
  await page.locator('#loadoutOpen').click();
  assert.equal(await page.locator('.loadout-item').count(),8);
  await page.locator('.loadout-equip[data-tool="uv"]').click();
  await page.locator('#username').fill('QA_Warden');
  await page.locator('#username').dispatchEvent('change');
  assert.equal((await page.locator('#myNameDisplay').textContent()).trim(),'QA_WARDEN');
  await page.locator('.character-choice[data-character="3"]').click();
  assert.equal((await page.locator('#characterName').textContent()).trim(),'NORA REED');
  await page.locator('.stage-choice[data-stage="6"]').click();
  assert.equal((await page.locator('#stageDescription').textContent()).includes('العاصفة'),true);
  await page.locator('.difficulty-choice[data-difficulty="hard"]').click();
  await page.locator('#localPreview').evaluate(el=>el.click());
  await page.waitForTimeout(900);
  const gameStarted=await page.locator('#gameUI').evaluate(e=>e.classList.contains('active'));
  if(!gameStarted){const diag=await page.evaluate(()=>({load:document.querySelector('#loadPercent')?.textContent,toast:document.querySelector('#toast')?.textContent,webgl:!!(document.querySelector('#sceneCanvas')?.getContext('webgl2')||document.querySelector('#sceneCanvas')?.getContext('webgl'))}));throw new Error('Local mission did not start: '+JSON.stringify(diag)+' pageErrors='+errors.join(' | '))}
  assert.equal((await page.locator('#hudStage').textContent()).trim(),'06 / 06');
  const canvas=await page.locator('#sceneCanvas').evaluate(el=>({w:el.width,h:el.height,webgl:!!(el.getContext('webgl2')||el.getContext('webgl'))}));
  assert(canvas.w>0&&canvas.h>0&&canvas.webgl,'WebGL canvas was not initialized');
  assert.deepEqual(errors,[],'browser threw uncaught errors: '+errors.join(' | '));

  const mobile=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'});
  mobile.on('pageerror',e=>errors.push(e.message));
  await mobile.goto('http://127.0.0.1:4173/',{waitUntil:'domcontentloaded',timeout:45000});
  await mobile.waitForFunction(()=>document.querySelector('#intro')?.classList.contains('active'),null,{timeout:20000});
  await mobile.locator('#enterLobby').click();
  await mobile.waitForFunction(()=>document.querySelector('#lobby')?.classList.contains('active'));
  assert.match(await mobile.locator('#myPlatform').textContent(),/MOBILE/);
  await mobile.locator('.stage-choice[data-stage="5"]').click();
  await mobile.locator('#localPreview').evaluate(el=>el.click());
  await mobile.waitForTimeout(900);
  const mobileGameStarted=await mobile.locator('#gameUI').evaluate(e=>e.classList.contains('active'));
  if(!mobileGameStarted)throw new Error('Mobile mission did not start; errors='+errors.join(' | '));
  assert.equal(await mobile.locator('#mobileControls').evaluate(e=>e.classList.contains('active')),true);
  assert.equal((await mobile.locator('#hudStage').textContent()).trim(),'05 / 06');
  assert.deepEqual(errors,[],'mobile browser threw uncaught errors: '+errors.join(' | '));

  const safari=await webkit.launch({headless:true});
  try{
   const safariPage=await safari.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'});
   safariPage.on('pageerror',e=>errors.push(e.message));
   await safariPage.goto('http://127.0.0.1:4173/',{waitUntil:'domcontentloaded',timeout:45000});
   await safariPage.waitForFunction(()=>document.querySelector('#intro')?.classList.contains('active'),null,{timeout:20000});
   await safariPage.locator('#enterLobby').click();
   await safariPage.waitForFunction(()=>document.querySelector('#lobby')?.classList.contains('active'));
   assert.match(await safariPage.locator('#myPlatform').textContent(),/MOBILE/);
   assert.equal(await safariPage.locator('.character-choice').count(),4);
   assert.equal(await safariPage.locator('.stage-choice').count(),6);
   assert.deepEqual(errors,[],'WebKit/Safari browser threw uncaught errors: '+errors.join(' | '));
  }finally{await safari.close()}
  console.log(JSON.stringify({result:'PASS',desktop:{title:'THE BLACK NIGHT',chapters:6,operatives:4,loadoutItems:8,webgl:true},chromiumMobile:{platform:'MOBILE',touchControls:true},webkitSafari:{platform:'MOBILE',chapters:6,operatives:4},uncaughtErrors:errors.length},null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
