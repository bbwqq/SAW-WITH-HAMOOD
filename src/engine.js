import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.164.1/build/three.module.js';

(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const state = {
    screen: 'loader', phase: 'lobby', stage: 1, unlocked: 1, seconds: 90, initialSeconds: 90,
    lastFrame: 0, lastSecond: 0, yaw: 0, pitch: 0, move: {x:0,z:0}, keys: new Set(),
    battery: 100, flashlight: true, paused: false, target: null, toastTimer: 0,
    stageData: {}, codeOne: '', codeThree: '', countdownTimer: null, countdownInterval: null,
    settings: {music:22,sfx:82,voice:85,sensitivity:65,quality:'high'},
    progress: {unlocked:1,completed:[],codeOne:'',codeThree:'',scrap:null,ownedItems:[]},
    selectedStage: 1,
    loadout: {skin:'prisoner',head:'iron',cap:'tactical',glasses:'tactical',outfit:'tactical',gloves:'black',flashlight:'warm',beamColor:'warm',badge:'none'},
    inventory: [], interactionLocked:false, cameraMode:'thirdPerson'
  };
  const STAGES = {
    1:{name:'الزنزانة المغلقة',time:90,brief:'الباب محكم الإغلاق. فتّش الزنزانة، التقط المفتاح المعدني، وافحص العلامات الثلاث قبل محاولة فك القفل.',objective:'ابحث عن المفتاح، واقرأ العلامات الثلاث، ثم افتح القفل.',intro:'لا تلمس لوحة القفل قبل فحص العلامات. هناك ثلاث إشارات متناثرة في الزنزانة، والمفتاح ليس بعيداً.'},
    2:{name:'غرفة التروس',time:100,brief:'الرهينة داخل القفص. أوقف الآلة بسحب الرافعات حسب الترتيب 3 ثم 1 ثم 2. أي خطأ يعيد الآلية إلى البداية.',objective:'راقب التروس واسحب الرافعات بالترتيب 3 ← 1 ← 2، ثم افتح القفص.',intro:'الغرفة أخطر مما تبدو. راقب اتجاه أسنان التروس واستنتج الرافعة الأولى؛ أي ترتيب خاطئ سيعيد الآلية.'},
    3:{name:'ممر الفخاخ',time:125,brief:'اجمع ثلاث بطاريات موزعة في الممر، ثم شغّل لوحة الكهرباء وافتح البوابة لإنقاذ الرهينة.',objective:'اجمع 3 بطاريات ثم شغّل لوحة الكهرباء وافتح البوابة.',intro:'الكشاف هو عينك في الظلام. راقب البطارية واجمع مصادر الطاقة الثلاثة.'},
    4:{name:'الغرفة الرئيسية',time:150,brief:'الاختبار الأخير. أدخل الشيفرة المجمعة من الاختبارات السابقة 417583 في لوحة الباب ثم اهرب.',objective:'أدخل الرمز المجمع 417583 في لوحة الخروج.',intro:'كل ما تعلمته يقود إلى هذه اللحظة. استخدم شيفرة المرحلتين السابقتين.'}
  };
  const progressKey = 'saw_with_hamood_progress_v2';
  const settingsKey = 'saw_with_hamood_settings_v2';
  const loadoutKey = 'saw_with_hamood_loadout_v1';
  const selectedStageKey = 'saw_with_hamood_selected_stage_v1';
  try { Object.assign(state.progress, JSON.parse(localStorage.getItem(progressKey) || '{}')); } catch {}
  try { Object.assign(state.settings, JSON.parse(localStorage.getItem(settingsKey) || '{}')); } catch {}
  if(state.progress.scrap===null||state.progress.scrap===undefined)state.progress.scrap=(state.progress.completed||[]).length*25;
  if(!Array.isArray(state.progress.ownedItems))state.progress.ownedItems=[];

  try { Object.assign(state.loadout, JSON.parse(localStorage.getItem(loadoutKey) || '{}')); } catch {}
  try { state.selectedStage = Math.max(1, Math.min(Number(state.progress.unlocked)||1, Number(localStorage.getItem(selectedStageKey)) || 1)); } catch { state.selectedStage = 1; }
  if (state.settings.quality !== 'low') state.settings.quality = 'high';
  state.unlocked = Math.max(1,Math.min(4,Number(state.progress.unlocked)||1));

  let renderer, scene, camera, clock, raycaster, flashlight, flashlightTarget, viewModel, ambient, redLights=[], composer=null, bloomPass=null, postMode="off";
  let lobbyAvatar=null, gameAvatar=null, lobbyRig=null, gameRig=null, avatarPointer=null, avatarLastX=0, avatarRotation=0, avatarParts={};
  let interactionLock=false, lastInteractionAt=0;
  let dustPoints=null,dustPositions=null,dustVelocity=null;
  let playerTorchSpot=null, playerTorchTarget=null, playerTorchLens=null, playerTorchBody=null;
  let prepKeyLight=null,prepKeyTarget=null,prepRimLight=null;
  let gltfLoaderBundlePromise=null;
  const externalCharacterCache=new Map();
  const externalAnimationCache=new Map();
  const EXTERNAL_CHARACTER_URLS={
    prisoner:'https://models.codelove.in/models/military-male-01.glb',
    operator:'https://models.codelove.in/models/military-female-02.glb',
    mechanic:'https://models.codelove.in/models/military-male-02.glb'
  };
  const EXTERNAL_ANIMATION_URLS={
    male:{
      idle:'https://models.codelove.in/animations/m_idle_neutral_01.glb',
      walk:'https://models.codelove.in/animations/m_walk_neutral_01.glb'
    },
    female:{
      idle:'https://models.codelove.in/animations/f_idle_neutral_01.glb',
      walk:'https://models.codelove.in/animations/f_walk_neutral_01.glb'
    }
  };

  let fpGloveMaterial=null, fpSleeveMaterial=null, fpTorchBodyMaterial=null, fpTorchHeadMaterial=null, fpTorchGripMaterial=null, fpLensMaterial=null, fpBadge=null, flashlightFill=null; 
  let tensionBeatSecond=-1;

  let colliders=[], interactables=[], stageObjects=[], worldGroup=null, player={x:0,z:3.6}, rendererReady=false;
  let audioCtx=null, masterGain=null, musicGain=null, sfxGain=null, oscillator=null, voiceActive=false;
  let mobilePointer=null, lookPointer=null, joyOrigin={x:0,y:0}, lookLast={x:0,y:0}, moving=false;
  const tmpV = new THREE.Vector3();

  function showScreen(name){
    const previous=state.screen;
    document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
    $('gameUI').classList.toggle('active',name==='game');
    if(name!=='game')$(name)?.classList.add('active');
    state.screen=name;
    if(name==='lobby')document.body.dataset.gamePhase='lobby';
    if(name==='lobby'&&(previous==='game'||previous==='stageSelect'||previous==='settingsPanel'||previous==='storePanel'||previous==='achievementsPanel'||previous==='creditsPanel')){
      if(rendererReady)createRoom(0);
      if(!lobbyAvatar)buildLobbyAvatar();
      updateLoadoutUI();
    }
    if(lobbyAvatar){lobbyAvatar.visible=name==='lobby';if(name==='lobby'){lobbyAvatar.position.set(.65,0,.55);if(lobbyRig?.parts?.plinth)lobbyRig.parts.plinth.visible=true;if(lobbyRig?.parts?.ring)lobbyRig.parts.ring.visible=true;}}
    if(gameAvatar)gameAvatar.visible=name==='game';
  }
  function saveProgress(){ try{localStorage.setItem(progressKey,JSON.stringify(state.progress));}catch{} }
  function saveSettings(){ try{localStorage.setItem(settingsKey,JSON.stringify(state.settings));}catch{} }
  function toast(message){ const el=$('toast');el.textContent=message;el.classList.add('show');clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>el.classList.remove('show'),1800); }
  function setObjective(text){$('objective').textContent='الهدف: '+text;}
  function updateSettingsUI(){
    $('musicLevel').value=state.settings.music;$('sfxLevel').value=state.settings.sfx;$('voiceLevel').value=state.settings.voice;
    $('sensitivity').value=state.settings.sensitivity;$('quality').value=state.settings.quality;
  }

  const LOADOUT_NAMES = {
    skin:{prisoner:'THE PRISONER',operator:'FIELD OPERATIVE',mechanic:'MAINTENANCE CREW'},
    head:{iron:'IRON MASK',cloth:'CLOTH MASK',bare:'NO MASK'},
    cap:{none:'NO CAP',tactical:'TACTICAL CAP',black:'BLACK CAP'},
    glasses:{none:'NO GLASSES',tactical:'TACTICAL GOGGLES',clear:'CLEAR GLASSES'},
    outfit:{tactical:'TACTICAL VEST',work:'UTILITY SUIT',inmate:'INMATE UNIFORM'},
    gloves:{black:'BLACK LEATHER',brown:'WORN LEATHER',red:'RED EDITION'},
    flashlight:{warm:'WARM WHITE',ice:'ICE WHITE',red:'RED NIGHT',blue:'TACTICAL BLUE',yellow:'AMBER BEAM'},
    badge:{none:'NO BADGE',saw:'TEST FACILITY',hazard:'HAZARD MARK'}
  };
  const LOADOUT_COLORS = {
    skin:{prisoner:'#81786a',operator:'#273b43',mechanic:'#98602e'},
    outfit:{tactical:'#283330',work:'#8b5429',inmate:'#5a554c'},
    gloves:{black:'#252729',brown:'#765039',red:'#8c2529'}
  };
  function saveLoadout(){
    try{localStorage.setItem(loadoutKey,JSON.stringify(state.loadout));}catch{}
  }
  function loadoutSound(){
    initAudio();
    sfx(410,.055,'square',.16);
    setTimeout(()=>sfx(118,.11,'sawtooth',.13),38);
  }
  function flashWardrobe(message='تم تجهيز العنصر'){
    const el=$('wardrobeToast');if(!el)return;
    el.textContent=message;el.classList.remove('show');void el.offsetWidth;el.classList.add('show');
    clearTimeout(state.wardrobeToastTimer);
    state.wardrobeToastTimer=setTimeout(()=>el.classList.remove('show'),1200);
  }
  function selectWardrobeTab(tab){
    document.querySelectorAll('.wardrobe-tab').forEach(el=>el.classList.toggle('active',el.dataset.tab===tab));
    document.querySelectorAll('.wardrobe-category').forEach(el=>el.classList.toggle('active',el.dataset.category===tab));
  }
  function updateLoadoutUI(){
    const ownedItems=state.progress.ownedItems||[];
    if(state.loadout.badge!=='none'&&!ownedItems.includes(state.loadout.badge)){state.loadout.badge='none';saveLoadout();updateAvatarAppearance();}
    document.querySelectorAll('.wardrobe-item[data-slot]').forEach(el=>{
      el.classList.toggle('active',state.loadout[el.dataset.slot]===el.dataset.value);
    });
    const name=$('avatarLoadoutName');if(name)name.textContent=LOADOUT_NAMES.skin[state.loadout.skin]||'FIELD OPERATIVE';
    const total=state.progress.completed?.length||0;
    $('playerCompleted') && ($('playerCompleted').textContent=`${total}/4`);
    $('playerUnlocked') && ($('playerUnlocked').textContent=String(state.progress.unlocked||1).padStart(2,'0'));
    $('playerScrap') && ($('playerScrap').textContent=String(state.progress.scrap||0).padStart(2,'0'));
    const owned=state.progress.ownedItems||[];
    document.querySelectorAll('.wardrobe-item[data-slot="badge"]').forEach(el=>{
      const badge=el.dataset.value,price=badge==='saw'?50:badge==='hazard'?50:0;
      const locked=badge!=='none'&&!owned.includes(badge);
      el.disabled=locked;el.classList.toggle('locked',locked);
      const small=el.querySelector('small');
      if(small)small.textContent=locked?'المتجر · '+price+' قطعة معدنية':(LOADOUT_NAMES.badge[badge]||'BADGE');
    });
    document.querySelectorAll('.store-unlock').forEach(el=>{
      const item=el.dataset.unlock,price=Number(el.dataset.price)||0,unlocked=owned.includes(item);
      el.disabled=unlocked||(state.progress.scrap||0)<price;
      el.textContent=unlocked?'تم الفتح':`فتح · ${price} قطعة`;
      el.classList.toggle('unlocked',unlocked);
    });
    document.querySelectorAll('.achievement-card').forEach(el=>{
      const stage=Number(el.dataset.achievement);
      el.classList.toggle('unlocked',(state.progress.completed||[]).includes(stage));
    });
    const title=$('selectedTestTitle'),time=$('selectedTestTime');
    if(title)title.textContent=STAGES[state.selectedStage]?.name||STAGES[1].name;
    if(time)time.innerHTML=`${formatTime(STAGES[state.selectedStage]?.time||90)} <i>⌄</i>`;
  }
  function applyLoadoutToViewModel(){
    const g=state.loadout.gloves||'black',out=state.loadout.outfit||'tactical',light=state.loadout.flashlight||'warm';
    const gloveColors={black:0x252729,brown:0x765039,red:0x8c2529};
    const sleeveColors={tactical:0x171e1c,work:0x5f381d,inmate:0x39352f};
    const bodyColors={classic:0x78807e,warm:0x78807e,ice:0x879298,red:0x4d2428,blue:0x254f8d,yellow:0x9a792c,industrial:0x4d5456};
    const beamColors={classic:0xffe2bf,warm:0xffd6a2,cool:0xe7f5ff,red:0xff333d,blue:0x559bff,yellow:0xffd04d,ice:0xe7f5ff,industrial:0xdce8ef};
    if(fpGloveMaterial)fpGloveMaterial.color.setHex(gloveColors[g]||gloveColors.black);
    if(fpSleeveMaterial)fpSleeveMaterial.color.setHex(sleeveColors[out]||sleeveColors.tactical);
    if(fpTorchBodyMaterial)fpTorchBodyMaterial.color.setHex(bodyColors[light]||bodyColors.classic);
    if(fpTorchHeadMaterial)fpTorchHeadMaterial.color.setHex(light==='red'?0x6c262b:light==='blue'?0x274d8b:light==='yellow'?0x9b7b30:light==='ice'?0xa1a7a7:0x6d7472);
    if(fpTorchGripMaterial)fpTorchGripMaterial.color.setHex(light==='red'?0x9b3035:light==='blue'?0x355d92:light==='yellow'?0x947c42:0x987f5d);
    if(fpLensMaterial){
      const color=beamColors[light]||beamColors.warm;
      fpLensMaterial.color.setHex(color);fpLensMaterial.emissive.setHex(color);fpLensMaterial.emissiveIntensity=light==='red'?2.3:1.5;
    }
    if(playerTorchBody)playerTorchBody.material.color.setHex(bodyColors[light]||bodyColors.classic);
    if(playerTorchLens){const color=beamColors[beam]||beamColors.warm;playerTorchLens.material.color.setHex(color);playerTorchLens.material.emissive.setHex(color);}
    if(playerTorchSpot)playerTorchSpot.color.setHex(beamColors[light]||beamColors.warm);
    if(fpBadge)fpBadge.visible=state.loadout.badge!=='none';
  }
  function updateAvatarAppearance(){applyRigLoadout(lobbyRig);applyRigLoadout(gameRig);}
  function makeLimb(parent,a,b,radius,mat){
    const av=new THREE.Vector3(...a),bv=new THREE.Vector3(...b),delta=bv.clone().sub(av);
    const length=delta.length(),mesh=new THREE.Mesh(new THREE.CylinderGeometry(radius*.82,radius,length,14),mat);
    mesh.position.copy(av).add(bv).multiplyScalar(.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.clone().normalize());
    mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);
    const capA=new THREE.Mesh(new THREE.SphereGeometry(radius,12,10),mat),capB=capA.clone();
    capA.position.copy(av);capB.position.copy(bv);capA.castShadow=capB.castShadow=true;parent.add(capA,capB);
    return {mesh,capA,capB};
  }
  function createHumanoidRig(){
    const group=new THREE.Group();
    const mat=(color,roughness=.82,metalness=.04)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
    const jacketMat=mat(0x26302d,.91),pantsMat=mat(0x303238,.94),skinMat=mat(0x9a806b,.8);
    const gloveMat=mat(0x202326,.92),bootMat=mat(0x17191b,.82,.18),armorMat=mat(0x4c5553,.68,.28);
    const maskMat=mat(0x969b98,.52,.72),badgeMat=mat(0xb63a40,.55,.2),darkMat=mat(0x111416,.72,.25);
    const glassMat=new THREE.MeshPhysicalMaterial({color:0x6e8997,roughness:.18,metalness:.45,transparent:true,opacity:.72});
    const sm=(parent,x,y,z,scale,material)=>{const m=new THREE.Mesh(new THREE.SphereGeometry(1,20,16),material);m.position.set(x,y,z);m.scale.set(...scale);m.castShadow=m.receiveShadow=true;parent.add(m);return m;};
    const legs=[],arms=[];
    for(const side of [-1,1]){
      const x=side*.19;
      const upper=makeLimb(group,[x,.43,0],[x,.88,0],.145,pantsMat);
      const lower=makeLimb(group,[x,.12,.015],[x,.48,0],.115,pantsMat);
      const knee=sm(group,x,.48,.13,[.145,.12,.08],armorMat);
      const boot=box(group,x,.09,.075,.29,.17,.45,bootMat),sole=box(group,x,.035,.08,.30,.045,.46,darkMat);
      legs.push({upper,lower,knee,boot,sole});
      const shoulder=[side*.34,1.48,0],elbow=[side*.47,1.12,.02],wrist=[side*.46,.82,.13];
      const upperArm=makeLimb(group,shoulder,elbow,.115,jacketMat),foreArm=makeLimb(group,elbow,wrist,.095,armorMat);
      const glove=sm(group,wrist[0],wrist[1]-.035,wrist[2]+.045,[.105,.10,.12],gloveMat);
      const shoulderPad=sm(group,side*.34,1.47,.05,[.17,.13,.17],armorMat);
      arms.push({upperArm,foreArm,glove,shoulderPad});
    }
    const pelvis=sm(group,0,.91,0,[.34,.25,.25],pantsMat);
    const torso=sm(group,0,1.34,0,[.39,.55,.27],jacketMat);
    const chest=box(group,0,1.38,.215,.54,.59,.105,armorMat);
    const centerZip=box(group,0,1.37,.273,.018,.47,.012,maskMat);
    const strapL=box(group,-.20,1.45,.28,.075,.60,.035,darkMat);strapL.rotation.z=-.17;
    const strapR=box(group,.20,1.45,.28,.075,.60,.035,darkMat);strapR.rotation.z=.17;
    const pouchL=box(group,-.16,1.20,.31,.16,.17,.075,darkMat),pouchR=box(group,.16,1.20,.31,.16,.17,.075,darkMat);
    const belt=box(group,0,.98,.22,.58,.09,.12,bootMat),buckle=box(group,0,.98,.29,.10,.10,.035,armorMat);
    cylinder(group,0,1.78,0,.105,.105,.18,skinMat,16);
    const head=sm(group,0,2.03,0,[.235,.29,.22],skinMat),hair=sm(group,0,2.19,-.025,[.25,.19,.24],darkMat),fringe=sm(group,0,2.13,.16,[.22,.10,.09],darkMat);
    const earL=sm(group,-.235,2.02,0,[.055,.08,.055],skinMat),earR=sm(group,.235,2.02,0,[.055,.08,.055],skinMat);
    const nose=sm(group,0,2.01,.218,[.035,.055,.045],skinMat),eyeL=sm(group,-.083,2.075,.187,[.026,.018,.012],darkMat),eyeR=sm(group,.083,2.075,.187,[.026,.018,.012],darkMat);
    const maskGroup=new THREE.Group();group.add(maskGroup);
    const mask=box(maskGroup,0,1.99,.215,.34,.16,.045,maskMat);for(let i=-2;i<=2;i++)box(maskGroup,i*.045,1.98,.244,.012,.055,.009,darkMat);
    const capGroup=new THREE.Group();group.add(capGroup);
    cylinder(capGroup,0,2.29,0,.205,.22,.20,darkMat,20);box(capGroup,0,2.235,.15,.34,.035,.25,darkMat);box(capGroup,0,2.26,.02,.40,.035,.36,armorMat);
    const glassesGroup=new THREE.Group();group.add(glassesGroup);
    const glassL=box(glassesGroup,-.078,2.075,.205,.11,.075,.025,glassMat),glassR=box(glassesGroup,.078,2.075,.205,.11,.075,.025,glassMat);
    box(glassesGroup,0,2.075,.22,.055,.018,.025,armorMat);box(glassesGroup,-.17,2.075,.06,.15,.018,.025,darkMat);box(glassesGroup,.17,2.075,.06,.15,.018,.025,darkMat);
    const badge=box(group,.22,1.47,.287,.13,.15,.035,badgeMat),badgeSymbol=box(group,.22,1.47,.31,.055,.075,.015,maskMat);
    const flashlightGroup=new THREE.Group();flashlightGroup.position.set(.46,.81,.18);group.add(flashlightGroup);
    const torchBodyMat=mat(0x78807e,.62,.72),torchHeadMat=mat(0x596163,.48,.82),torchLensMat=new THREE.MeshStandardMaterial({color:0xffd58b,emissive:0xffd58b,emissiveIntensity:1.5,roughness:.16,metalness:.12});
    const torchBody=cylinder(flashlightGroup,0,0,.18,.065,.065,.42,torchBodyMat,20,[Math.PI/2,0,0]);
    const torchHead=cylinder(flashlightGroup,0,0,.39,.105,.08,.16,torchHeadMat,24,[Math.PI/2,0,0]);
    const torchLens=cylinder(flashlightGroup,0,0,.49,.078,.078,.025,torchLensMat,24,[Math.PI/2,0,0]);
    for(let j=0;j<3;j++)cylinder(flashlightGroup,0,0,.08+j*.095,.071,.071,.025,armorMat,20,[Math.PI/2,0,0]);
    const flashlightSpot=new THREE.SpotLight(0xfff0d7,0,19,Math.PI/7,.48,1.2);
    flashlightSpot.position.set(.46,.82,.58);flashlightSpot.castShadow=true;flashlightSpot.shadow.mapSize.set(512,512);
    const flashlightTarget=new THREE.Object3D();flashlightTarget.position.set(.46,.76,8.5);
    group.add(flashlightSpot,flashlightTarget);flashlightSpot.target=flashlightTarget;
    const softFill=new THREE.PointLight(0xffe0ba,0,4,1.8);softFill.position.set(.46,.8,.45);group.add(softFill);
    const plinth=cylinder(group,0,.025,0,.66,.72,.12,mat(0x282a2a,.48,.65),36);
    const ring=new THREE.Mesh(new THREE.TorusGeometry(.68,.014,8,60),mat(0xb28758,.35,.72));ring.rotation.x=Math.PI/2;ring.position.y=.095;group.add(ring);
    const accent=new THREE.PointLight(0xb78658,2.1,5,1.8);accent.position.set(0,2.55,.75);group.add(accent);
    return {group,parts:{torso,pelvis,chest,strapL,strapR,pouchL,pouchR,arms,legs,head,hair,fringe,maskGroup,mask,capGroup,glassesGroup,badge,badgeSymbol,flashlightGroup,flashlightSpot,flashlightTarget,softFill,torchBodyMat,torchHeadMat,torchLensMat,torchBody,torchHead,torchLens,plinth,ring,accent,eyeL,eyeR,nose}};
  }
  function applyRigLoadout(rig){
    if(!rig)return;const p=rig.parts,l=state.loadout;
    const skinTone={prisoner:0x9a806b,operator:0x987a67,mechanic:0xa98569};
    const jacketTone={tactical:0x26302d,work:0x78512d,inmate:0x615b51};
    const pantTone={prisoner:0x303238,operator:0x202d34,mechanic:0x39302a};
    const gloveTone={black:0x202326,brown:0x765039,red:0x8c2529};
    const beam={warm:0xffd9a0,ice:0xe5f5ff,cool:0xe5f5ff,red:0xff303b,blue:0x4f91ff,yellow:0xffc34c};
    const torchBodyTone={warm:0x78807e,ice:0x9ca6ad,red:0x4d2428,blue:0x294d82,yellow:0x92762e};
    const torchHeadTone={warm:0x596163,ice:0xa8b1b8,red:0x6c262b,blue:0x315b94,yellow:0xa28741};
    p.torso.material.color.setHex(jacketTone[l.outfit]||jacketTone.tactical);
    p.chest.material.color.setHex(l.outfit==='work'?0x956330:l.outfit==='inmate'?0x746b5d:0x4c5553);
    p.pelvis.material.color.setHex(pantTone[l.skin]||pantTone.prisoner);
    p.head.material.color.setHex(skinTone[l.skin]||skinTone.prisoner);
    p.hair.material.color.setHex(l.skin==='operator'?0x1b1b20:l.skin==='mechanic'?0x6b4a2f:0x24201d);
    p.maskGroup.visible=l.head!=='bare';p.mask.material.color.setHex(l.head==='iron'?0x969b98:0x2a2927);
    p.capGroup.visible=l.cap!=='none';p.capGroup.children.forEach(o=>{if(o.material)o.material.color.setHex(l.cap==='tactical'?0x3a4842:0x17191b);});
    p.glassesGroup.visible=l.glasses!=='none';p.glassesGroup.children.forEach(o=>{if(o.material){o.material.color.setHex(l.glasses==='clear'?0x94b4c5:0x15232c);if(l.glasses==='clear')o.material.opacity=.35;}});
    p.arms.forEach(a=>{for(const limb of [a.upperArm,a.foreArm]){limb.mesh.material.color.setHex(jacketTone[l.outfit]||jacketTone.tactical);limb.capA.material.color.setHex(jacketTone[l.outfit]||jacketTone.tactical);limb.capB.material.color.setHex(jacketTone[l.outfit]||jacketTone.tactical);}a.glove.material.color.setHex(gloveTone[l.gloves]||gloveTone.black);});
    p.legs.forEach(leg=>{leg.upper.mesh.material.color.setHex(pantTone[l.skin]||pantTone.prisoner);leg.lower.mesh.material.color.setHex(pantTone[l.skin]||pantTone.prisoner);});
    p.badge.visible=l.badge!=='none';p.badgeSymbol.visible=l.badge!=='none';
    const beamHex=beam[l.flashlight]||beam[l.beamColor]||beam.warm;
    p.torchBodyMat.color.setHex(torchBodyTone[l.flashlight]||torchBodyTone.warm);
    p.torchHeadMat.color.setHex(torchHeadTone[l.flashlight]||torchHeadTone.warm);
    p.torchLensMat.color.setHex(beamHex);p.torchLensMat.emissive.setHex(beamHex);p.flashlightSpot.color.setHex(beamHex);p.softFill.color.setHex(beamHex);
    applyExternalRigAppearance(rig);
  }
  async function getGLTFLoaderBundle(){
    if(!gltfLoaderBundlePromise){
      gltfLoaderBundlePromise=Promise.all([
        import('https://cdn.jsdelivr.net/npm/three@0.164.1/examples/jsm/loaders/GLTFLoader.js'),
        import('https://cdn.jsdelivr.net/npm/three@0.164.1/examples/jsm/utils/SkeletonUtils.js'),
        import('https://cdn.jsdelivr.net/npm/three@0.164.1/examples/jsm/libs/meshopt_decoder.module.js')
      ]).then(([loader,utils,meshopt])=>({
        GLTFLoader:loader.GLTFLoader,
        cloneSkeleton:utils.clone,
        MeshoptDecoder:meshopt.MeshoptDecoder
      }));
    }
    return gltfLoaderBundlePromise;
  }
  async function getCharacterAsset(skin){
    const key=EXTERNAL_CHARACTER_URLS[skin]?skin:'prisoner';
    if(!externalCharacterCache.has(key)){
      const promise=(async()=>{
        const {GLTFLoader,MeshoptDecoder}=await getGLTFLoaderBundle();
        const loader=new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        return loader.loadAsync(EXTERNAL_CHARACTER_URLS[key]);
      })();
      externalCharacterCache.set(key,promise);
    }
    return externalCharacterCache.get(key);
  }
  async function getCharacterAnimations(skin){
    const gender=skin==='operator'?'female':'male';
    if(!externalAnimationCache.has(gender)){
      const promise=(async()=>{
        const {GLTFLoader,MeshoptDecoder}=await getGLTFLoaderBundle();
        const loader=new GLTFLoader();loader.setMeshoptDecoder(MeshoptDecoder);
        const urls=EXTERNAL_ANIMATION_URLS[gender];
        const [idleGLTF,walkGLTF]=await Promise.all([
          loader.loadAsync(urls.idle),loader.loadAsync(urls.walk)
        ]);
        return {
          idle:idleGLTF.animations?.[0]||null,
          walk:walkGLTF.animations?.[0]||null
        };
      })();
      externalAnimationCache.set(gender,promise);
    }
    return externalAnimationCache.get(gender);
  }
  function chooseClip(clips,pattern){
    return clips.find(clip=>pattern.test(clip.name||''))||null;
  }
  function normalizeCharacterModel(model,targetHeight=1.98){
    // Keep authoring transforms: many GLBs use a non-unit root scale and/or offset.
    model.updateMatrixWorld(true);
    // glTF is Y-up by specification. Do not infer an up-axis from the bounding box:
    // a rigged T-pose can be wider than it is tall because its arms are extended.
    const bounds=new THREE.Box3().setFromObject(model);
    const size=bounds.getSize(new THREE.Vector3());
    const height=Math.max(.001,size.y),ratio=targetHeight/height;
    const center=bounds.getCenter(new THREE.Vector3());
    model.scale.copy(model.scale).multiplyScalar(ratio);
    model.position.sub(new THREE.Vector3(center.x,bounds.min.y,center.z)).multiplyScalar(ratio);
    model.updateMatrixWorld(true);
    const fittedBounds=new THREE.Box3().setFromObject(model);
    const fittedSize=fittedBounds.getSize(new THREE.Vector3());
    const fittedCenter=fittedBounds.getCenter(new THREE.Vector3());
    return {height:fittedSize.y,width:fittedSize.x,depth:fittedSize.z,minY:fittedBounds.min.y,centerY:fittedCenter.y};
  }
  function applyExternalRigAppearance(rig){
    if(!rig?.externalModel)return;
    const outfitColors={tactical:0x59665b,work:0x826043,inmate:0x6b6660};
    const beamColors={warm:0xffd9a0,ice:0xe5f5ff,red:0xff303b,blue:0x4f91ff,yellow:0xffc34c};
    const beam=beamColors[state.loadout.flashlight]||beamColors.warm;
    rig.externalModel.traverse(object=>{
      if(!object.isMesh)return;
      const name=(object.name||'').toLowerCase();
      if(/helmet|cap|hat|headgear/.test(name))object.visible=state.loadout.cap!=='none';
      if(/goggle|glasses|eyewear/.test(name))object.visible=state.loadout.glasses!=='none';
      if(/balaclava|face.?mask|gas.?mask/.test(name))object.visible=state.loadout.head!=='bare';
      const materials=Array.isArray(object.material)?object.material:[object.material];
      for(const material of materials){
        if(!material)continue;
        if(!material.userData.sawBaseColor&&material.color){
          material.userData.sawBaseColor=material.color.clone();
        }
        if(material.color&&/(uniform|jacket|shirt|cloth|fabric|pants|trouser|vest|sleeve)/.test((material.name||name).toLowerCase())){
          const tint=new THREE.Color(outfitColors[state.loadout.outfit]||outfitColors.tactical);
          material.color.copy(material.userData.sawBaseColor||new THREE.Color(0xffffff)).lerp(tint,.18);
        }
        if(material.roughness!==undefined&&/metal|armor|armour|helmet|vest/.test((material.name||name).toLowerCase())){
          material.roughness=Math.min(.94,Math.max(.38,material.roughness));
        }
      }
    });
    if(rig.externalSpot)rig.externalSpot.color.setHex(beam);
    if(rig.externalLens?.material){
      rig.externalLens.material.color.setHex(beam);
      rig.externalLens.material.emissive.setHex(beam);
    }
  }
  function addExternalFlashlight(rig){
    const prop=new THREE.Group();
    const bodyMat=new THREE.MeshStandardMaterial({color:0x4b5558,metalness:.82,roughness:.36});
    const gripMat=new THREE.MeshStandardMaterial({color:0x252a2c,metalness:.28,roughness:.82});
    const lensMat=new THREE.MeshStandardMaterial({color:0xffd9a0,emissive:0xffd9a0,emissiveIntensity:1.4,metalness:.18,roughness:.18});
    const barrel=cylinder(prop,0,0,0,.052,.052,.34,bodyMat,20,[Math.PI/2,0,0]);
    const head=cylinder(prop,0,0,.185,.083,.071,.115,bodyMat,24,[Math.PI/2,0,0]);
    const lens=cylinder(prop,0,0,.251,.066,.066,.018,lensMat,24,[Math.PI/2,0,0]);
    for(let i=0;i<3;i++)cylinder(prop,0,0,-.11+i*.09,.056,.056,.019,gripMat,18,[Math.PI/2,0,0]);
    prop.position.set(.24,1.12,.19);
    prop.rotation.x=-.10;
    rig.group.add(prop);
    const target=new THREE.Object3D();target.position.set(.24,1.03,7.4);rig.group.add(target);
    const spot=new THREE.SpotLight(0xffd9a0,0,18,Math.PI/7,.48,1.35);
    spot.position.set(.24,1.12,.35);spot.castShadow=true;spot.shadow.mapSize.set(512,512);
    rig.group.add(spot);spot.target=target;
    rig.externalTorch=prop;rig.externalSpot=spot;rig.externalTarget=target;rig.externalLens=lens;
    applyExternalRigAppearance(rig);
  }
  async function loadExternalCharacter(rig,skin,kind){
    if(!rig)return;
    const token=(rig.externalLoadToken||0)+1;rig.externalLoadToken=token;
    try{
      const [gltf,{cloneSkeleton}]=await Promise.all([getCharacterAsset(skin),getGLTFLoaderBundle()]);
      if(rig.externalLoadToken!==token)return;
      const model=cloneSkeleton(gltf.scene);
      const lobbyTargetHeight=window.matchMedia('(max-width: 720px)').matches?1.62:2.42;
      const fitted=normalizeCharacterModel(model,kind==='lobby'?lobbyTargetHeight:1.98);
      model.traverse(object=>{
        if(object.isMesh){
          object.userData.sawExternalCharacter=true;
          object.castShadow=true;object.receiveShadow=true;
          if(Array.isArray(object.material))object.material.forEach(mat=>{if(mat)mat.needsUpdate=true;});
          else if(object.material)object.material.needsUpdate=true;
        }
      });
      if(rig.externalModel)rig.group.remove(rig.externalModel);
      rig.group.traverse(object=>{
        if(object.isMesh&&!object.userData.sawExternalCharacter)object.visible=false;
      });
      model.rotation.y=0;
      rig.group.add(model);rig.externalModel=model;rig.externalModelSkin=skin;
      if(rig.parts?.plinth)rig.parts.plinth.visible=false;
      if(rig.parts?.ring)rig.parts.ring.visible=false;
      if(rig.parts?.accent)rig.parts.accent.visible=false;
      if(rig.parts?.flashlightGroup)rig.parts.flashlightGroup.visible=false;
      if(rig.parts?.flashlightSpot)rig.parts.flashlightSpot.intensity=0;
      if(rig.parts?.softFill)rig.parts.softFill.intensity=0;
      rig.externalMixer=new THREE.AnimationMixer(model);
      rig.externalIdleAction=null;rig.externalWalkAction=null;rig.externalActiveAction=null;
      const applyMotionClips=(idle,walk)=>{
        if(rig.externalLoadToken!==token||!rig.externalMixer)return;
        if(idle&&!rig.externalIdleAction)rig.externalIdleAction=rig.externalMixer.clipAction(idle);
        if(walk&&!rig.externalWalkAction)rig.externalWalkAction=rig.externalMixer.clipAction(walk);
        if(!rig.externalActiveAction&&rig.externalIdleAction){
          rig.externalActiveAction=rig.externalIdleAction;
          rig.externalIdleAction.play();
        }
        document.body.dataset[kind+'CharacterIdle']=rig.externalIdleAction?'ready':'fallback';
        document.body.dataset[kind+'CharacterWalk']=rig.externalWalkAction?'ready':'fallback';
      };
      const embeddedIdle=chooseClip(gltf.animations||[],/idle|stand|breath/i);
      const embeddedWalk=chooseClip(gltf.animations||[],/walk|run/i);
      applyMotionClips(embeddedIdle,embeddedWalk);
      addExternalFlashlight(rig);applyExternalRigAppearance(rig);
      // The character is usable immediately; optional motion clips load independently after it is visible.
      document.body.dataset[kind+'Character']='high-detail';
      document.body.dataset[kind+'CharacterHeight']=fitted.height.toFixed(3);
      document.body.dataset[kind+'CharacterFeetY']=fitted.minY.toFixed(3);
      document.body.dataset[kind+'CharacterIdle']=rig.externalIdleAction?'ready':'loading';
      document.body.dataset[kind+'CharacterWalk']=rig.externalWalkAction?'ready':'loading';
      document.body.dataset.characterAsset=skin;
      if(!embeddedIdle||!embeddedWalk){
        getCharacterAnimations(skin).then(clips=>{
          if(rig.externalLoadToken!==token)return;
          applyMotionClips(clips.idle,clips.walk);
        }).catch(animationError=>{
          if(rig.externalLoadToken!==token)return;
          console.warn('Character motion clips unavailable; breathing fallback active:',animationError);
          document.body.dataset[kind+'CharacterIdle']=rig.externalIdleAction?'ready':'fallback';
          document.body.dataset[kind+'CharacterWalk']=rig.externalWalkAction?'ready':'fallback';
        });
      }
    }catch(error){
      if(rig.externalLoadToken!==token)return;
      console.warn('High-detail character unavailable; using procedural fallback:',error);
      document.body.dataset[kind+'CharacterError']=String(error?.message||error||'unknown').slice(0,240);
      document.body.dataset[kind+'Character']='fallback';
    }
  }
  function updateCharacterAnimation(rig,dt,shouldWalk=false){
    if(!rig)return;
    const next=(shouldWalk&&rig.externalWalkAction)?rig.externalWalkAction:rig.externalIdleAction;
    if(next&&next!==rig.externalActiveAction){
      rig.externalActiveAction?.fadeOut(.22);
      next.reset().fadeIn(.22).play();rig.externalActiveAction=next;
    }
    if(rig.externalMixer)rig.externalMixer.update(dt);
    if(rig.externalModel&&!rig.externalIdleAction){
      rig.externalModel.position.y=Math.sin(performance.now()*.0018)*.009;
    }
  }
  function buildLobbyAvatar(){
    if(lobbyAvatar)scene.remove(lobbyAvatar);
    lobbyRig=createHumanoidRig();lobbyAvatar=lobbyRig.group;lobbyAvatar.position.set(.65,0,.55);scene.add(lobbyAvatar);
    avatarParts=lobbyRig.parts;playerTorchSpot=lobbyRig.parts.flashlightSpot;playerTorchTarget=lobbyRig.parts.flashlightTarget;playerTorchLens=lobbyRig.parts.torchLens;playerTorchBody=lobbyRig.parts.torchBody;applyRigLoadout(lobbyRig);
    document.body.dataset.lobbyAvatar='ready';document.body.dataset.lobbyCharacter='loading';document.body.dataset.lobbyCharacterZ=lobbyAvatar.position.z.toFixed(2);
    loadExternalCharacter(lobbyRig,state.loadout.skin,'lobby');
  }
  function buildGameAvatar(){
    if(gameAvatar)scene.remove(gameAvatar);
    gameRig=createHumanoidRig();gameAvatar=gameRig.group;gameAvatar.position.set(player.x,0,player.z);gameAvatar.rotation.y=Math.PI;
    gameRig.parts.plinth.visible=false;gameRig.parts.ring.visible=false;gameRig.parts.accent.visible=false;
    scene.add(gameAvatar);playerTorchSpot=gameRig.parts.flashlightSpot;playerTorchTarget=gameRig.parts.flashlightTarget;playerTorchLens=gameRig.parts.torchLens;playerTorchBody=gameRig.parts.torchBody;applyRigLoadout(gameRig);
    document.body.dataset.gameAvatar='ready';document.body.dataset.gameCharacter='loading';
    loadExternalCharacter(gameRig,state.loadout.skin,'game');
  }
  function updateAvatarAppearance(){
    applyRigLoadout(lobbyRig);applyRigLoadout(gameRig);
    if(lobbyRig&&lobbyRig.externalModelSkin!==state.loadout.skin)loadExternalCharacter(lobbyRig,state.loadout.skin,'lobby');
    if(gameRig&&gameRig.externalModelSkin!==state.loadout.skin)loadExternalCharacter(gameRig,state.loadout.skin,'game');
    applyExternalRigAppearance(lobbyRig);applyExternalRigAppearance(gameRig);
  }
  function updateSelectedStage(stage){
    state.selectedStage=Math.max(1,Math.min(Number(state.progress.unlocked)||1,Number(stage)||1));
    try{localStorage.setItem(selectedStageKey,String(state.selectedStage));}catch{}
    updateLoadoutUI();fillStageCards();
  }
  function renderAchievements(){updateLoadoutUI();showScreen('achievementsPanel');}

  function initAudio(){
    if(audioCtx){if(audioCtx.state==='suspended')audioCtx.resume();return;}
    const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
    audioCtx=new AC();masterGain=audioCtx.createGain();musicGain=audioCtx.createGain();sfxGain=audioCtx.createGain();
    musicGain.gain.value=state.settings.music/100*.22;sfxGain.gain.value=state.settings.sfx/100*.7;masterGain.gain.value=.8;
    musicGain.connect(masterGain);sfxGain.connect(masterGain);masterGain.connect(audioCtx.destination);
    oscillator=audioCtx.createOscillator();const filter=audioCtx.createBiquadFilter();const droneGain=audioCtx.createGain();
    oscillator.type='sawtooth';oscillator.frequency.value=43;filter.type='lowpass';filter.frequency.value=115;droneGain.gain.value=.13;
    oscillator.connect(filter);filter.connect(droneGain);droneGain.connect(musicGain);oscillator.start();
  }
  function sfx(freq=180,duration=.12,type='sine',volume=.3){
    if(!audioCtx)initAudio();if(!audioCtx)return;
    const osc=audioCtx.createOscillator(),gain=audioCtx.createGain();osc.type=type;osc.frequency.setValueAtTime(freq,audioCtx.currentTime);gain.gain.setValueAtTime(Math.max(.001,volume*state.settings.sfx/100),audioCtx.currentTime);gain.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+duration);osc.connect(gain);gain.connect(sfxGain||audioCtx.destination);osc.start();osc.stop(audioCtx.currentTime+duration);
  }
  function speak(text){
    return new Promise(resolve=>{
      const synth=window.speechSynthesis;if(!synth||state.settings.voice<=0){resolve();return;}
      synth.cancel();voiceActive=true;if(musicGain&&audioCtx)musicGain.gain.setTargetAtTime(state.settings.music/100*.22*.3,audioCtx.currentTime,.08);
      let done=false;let safetyTimer;
      const restore=()=>{if(done)return;done=true;clearTimeout(safetyTimer);voiceActive=false;if(musicGain&&audioCtx)musicGain.gain.setTargetAtTime(state.settings.music/100*.22,audioCtx.currentTime,.15);resolve();};
      const utterance=new SpeechSynthesisUtterance(text);utterance.lang='ar-SA';utterance.rate=.88;utterance.pitch=.72;utterance.volume=state.settings.voice/100;
      utterance.onend=restore;utterance.onerror=restore;safetyTimer=setTimeout(restore,Math.max(7000,text.length*115));synth.speak(utterance);
    });
  }
  function syncAudioSettings(){if(musicGain&&audioCtx&&!voiceActive)musicGain.gain.setTargetAtTime(state.settings.music/100*.22,audioCtx.currentTime,.05);if(sfxGain&&audioCtx)sfxGain.gain.setTargetAtTime(state.settings.sfx/100*.7,audioCtx.currentTime,.05);}

  function canvasTexture(kind='concrete',channel='color'){
    const canvas=document.createElement('canvas');canvas.width=768;canvas.height=768;const c=canvas.getContext('2d');
    if(channel==='normal'){
      c.fillStyle='#8080ff';c.fillRect(0,0,768,768);
      for(let i=0;i<18000;i++){const n=(Math.random()*34-17)|0;const r=Math.max(0,Math.min(255,128+n));const g=Math.max(0,Math.min(255,128+n));c.fillStyle=`rgb(${r},${g},255)`;c.fillRect(Math.random()*768,Math.random()*768,1+Math.random()*5,1+Math.random()*5);}
    }else if(channel==='roughness'){
      const base=kind==='metal'?138:kind==='rust'?228:205;c.fillStyle=`rgb(${base},${base},${base})`;c.fillRect(0,0,768,768);
      for(let i=0;i<14000;i++){const v=Math.max(0,Math.min(255,base+(Math.random()-.5)*90));c.fillStyle=`rgb(${v|0},${v|0},${v|0})`;c.fillRect(Math.random()*768,Math.random()*768,1+Math.random()*6,1+Math.random()*6);}
    }else if(kind==='concrete'){
      const g=c.createLinearGradient(0,0,768,768);g.addColorStop(0,'#8a8379');g.addColorStop(.48,'#68635d');g.addColorStop(1,'#484642');c.fillStyle=g;c.fillRect(0,0,768,768);
      for(let i=0;i<17000;i++){const v=65+Math.random()*145;c.fillStyle=`rgba(${v|0},${(v*.94)|0},${(v*.86)|0},${.04+Math.random()*.16})`;const x=Math.random()*768,y=Math.random()*768;c.fillRect(x,y,1+Math.random()*5,1+Math.random()*5);}
      for(let i=0;i<22;i++){const x=Math.random()*768,y=Math.random()*768;c.fillStyle=`rgba(25,20,17,${.04+Math.random()*.1})`;c.beginPath();c.ellipse(x,y,20+Math.random()*90,35+Math.random()*170,Math.random(),0,Math.PI*2);c.fill();}
      for(let i=0;i<34;i++){c.strokeStyle='rgba(27,24,22,.24)';c.lineWidth=.7+Math.random()*2;c.beginPath();let x=Math.random()*768,y=Math.random()*768;c.moveTo(x,y);for(let j=0;j<6;j++){x+=(Math.random()-.5)*65;y+=(Math.random()-.5)*65;c.lineTo(x,y);}c.stroke();}
      for(let i=0;i<36;i++){const x=Math.random()*768;c.fillStyle='rgba(20,17,15,.08)';c.fillRect(x,0,2+Math.random()*10,768);}
    }else if(kind==='rust'){
      const g=c.createLinearGradient(0,0,768,768);g.addColorStop(0,'#515452');g.addColorStop(.42,'#383632');g.addColorStop(1,'#242a2b');c.fillStyle=g;c.fillRect(0,0,768,768);
      for(let i=0;i<9500;i++){const r=82+Math.random()*115;const alpha=.05+Math.random()*.25;c.fillStyle=`rgba(${r|0},${(r*.58)|0},${(r*.38)|0},${alpha})`;c.beginPath();c.ellipse(Math.random()*768,Math.random()*768,2+Math.random()*18,2+Math.random()*11,Math.random(),0,Math.PI*2);c.fill();}
      for(let i=0;i<140;i++){c.strokeStyle=`rgba(190,145,105,${.08+Math.random()*.2})`;c.lineWidth=.5+Math.random()*2;c.beginPath();const x=Math.random()*768,y=Math.random()*768;c.moveTo(x,y);c.lineTo(x+(Math.random()-.5)*40,y+12+Math.random()*70);c.stroke();}
      for(let i=0;i<90;i++){c.fillStyle='rgba(8,10,11,.16)';c.fillRect(Math.random()*768,Math.random()*768,1+Math.random()*7,8+Math.random()*50);}
    }else{
      const g=c.createLinearGradient(0,0,768,768);g.addColorStop(0,'#5c6263');g.addColorStop(.5,'#343a3c');g.addColorStop(1,'#202426');c.fillStyle=g;c.fillRect(0,0,768,768);
      for(let i=0;i<13500;i++){const v=75+Math.random()*150;c.fillStyle=`rgba(${v|0},${v|0},${v|0},${Math.random()*.18})`;c.fillRect(Math.random()*768,Math.random()*768,1+Math.random()*3,2+Math.random()*22);}
      for(let i=0;i<80;i++){c.strokeStyle='rgba(215,210,198,.15)';c.lineWidth=.5+Math.random()*1.6;c.beginPath();const x=Math.random()*768,y=Math.random()*768;c.moveTo(x,y);c.lineTo(x+(Math.random()-.5)*120,y+(Math.random()-.5)*15);c.stroke();}
    }
    const texture=new THREE.CanvasTexture(canvas);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(2,2);texture.colorSpace=channel==='color'?THREE.SRGBColorSpace:THREE.NoColorSpace;texture.anisotropy=4;return texture;
  }
  const mats={};
  function material(name,color,roughness=.9,metalness=0,texture=null){
    const key=name+color;if(mats[key])return mats[key];mats[key]=new THREE.MeshStandardMaterial({color,roughness,metalness,map:texture||null});return mats[key];
  }
  const concreteTex=canvasTexture('concrete'),rustTex=canvasTexture('rust'),metalTex=canvasTexture('metal');
  const concreteNormal=canvasTexture('concrete','normal'),concreteRough=canvasTexture('concrete','roughness'),metalNormal=canvasTexture('metal','normal'),metalRough=canvasTexture('metal','roughness');
  function pbr(name,color,roughness,metalness,map,normalMap,roughnessMap){const m=new THREE.MeshStandardMaterial({color,roughness,metalness,map,normalMap,roughnessMap});return m;}
  const MAT={wall:pbr('wall','#c4b8a8',.96,0,concreteTex,concreteNormal,concreteRough),floor:pbr('floor','#8b8378',.93,0,concreteTex,concreteNormal,concreteRough),metal:pbr('metal','#a0a2a0',.52,.82,metalTex,metalNormal,metalRough),rust:pbr('rust','#75665d',.82,.46,rustTex,metalNormal,concreteRough),dark:material('dark','#242629',.86,.35),red:material('red','#a51a23',.48,.25),yellow:material('yellow','#e7bf52',.58,.12),skin:material('skin','#a47d68',.82),cloth:material('cloth','#29292a',.94),glass:new THREE.MeshPhysicalMaterial({color:0x9bb0b4,metalness:.08,roughness:.18,transparent:true,opacity:.34,side:THREE.DoubleSide}),white:material('white','#d8d1c4',.82)};
  function box(parent,x,y,z,w,h,d,mat,opts={}){const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);mesh.position.set(x,y,z);mesh.castShadow=true;mesh.receiveShadow=true;if(opts.name)mesh.name=opts.name;if(opts.userData)Object.assign(mesh.userData,opts.userData);parent.add(mesh);return mesh;}
  function cylinder(parent,x,y,z,r1,r2,h,mat,segments=16,rotation=null){const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,segments),mat);mesh.position.set(x,y,z);if(rotation)mesh.rotation.set(...rotation);parent.add(mesh);return mesh;}
  function sphere(parent,x,y,z,r,mat){const mesh=new THREE.Mesh(new THREE.SphereGeometry(r,12,9),mat);mesh.position.set(x,y,z);parent.add(mesh);return mesh;}
  function addCollider(x,z,w,d){colliders.push({x,z,w,d});}
  function addInteractable(mesh,label,action,radius=3.5){mesh.userData.interactLabel=label;mesh.userData.action=action;mesh.userData.range=radius;interactables.push(mesh);return mesh;}
  function clearWorld(){if(!worldGroup)return;worldGroup.traverse(o=>{if(o.geometry)o.geometry.dispose();});scene.remove(worldGroup);worldGroup=null;colliders=[];interactables=[];stageObjects=[];redLights=[];dustPoints=null;dustPositions=null;dustVelocity=null;}
  function addDustField(parent){
    const count=150;dustPositions=new Float32Array(count*3);dustVelocity=new Float32Array(count);
    for(let i=0;i<count;i++){dustPositions[i*3]=(Math.random()-.5)*10.5;dustPositions[i*3+1]=.25+Math.random()*3.4;dustPositions[i*3+2]=(Math.random()-.5)*9.5;dustVelocity[i]=.10+Math.random()*.24;}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(dustPositions,3));
    dustPoints=new THREE.Points(geo,new THREE.PointsMaterial({color:0xc7b89f,size:.025,transparent:true,opacity:.23,depthWrite:false,sizeAttenuation:true}));parent.add(dustPoints);
  }
  function updateDust(dt,time){if(!dustPoints||!dustPositions||!dustVelocity)return;for(let i=0;i<dustVelocity.length;i++){const k=i*3;dustPositions[k]+=Math.sin(time*.5+i)*dt*.012;dustPositions[k+1]+=dustVelocity[i]*dt;if(dustPositions[k+1]>4){dustPositions[k+1]=.18;dustPositions[k]=(Math.random()-.5)*10.5;dustPositions[k+2]=(Math.random()-.5)*9.5;}}dustPoints.geometry.attributes.position.needsUpdate=true;}
  function makeLamp(parent,x,y,z){
    cylinder(parent,x,y,z,.055,.055,.52,MAT.metal,12);
    const cage=box(parent,x,y-.25,z,.34,.38,.28,MAT.dark);
    const bulb=sphere(parent,x,y-.25,z,.14,new THREE.MeshStandardMaterial({color:0xff5550,emissive:0xff1e24,emissiveIntensity:3.2,roughness:.3}));
    const glow=new THREE.PointLight(0xff2933,3.4,13,1.45);glow.position.set(x,y-.3,z);glow.castShadow=false;parent.add(glow);redLights.push({light:glow,phase:Math.random()*5});
    const hood=box(parent,x,y-.03,z-.12,.48,.08,.42,MAT.metal);hood.rotation.x=-.12;
  }
  function makeDoor(parent,label,action){
    const group=new THREE.Group();group.position.set(0,0,-4.82);parent.add(group);
    box(group,0,1.47,0,2.32,3.02,.24,MAT.dark);
    box(group,-1.02,1.48,.16,.16,3.02,.24,MAT.metal);box(group,1.02,1.48,.16,.16,3.02,.24,MAT.metal);
    box(group,0,2.91,.16,2.2,.16,.24,MAT.metal);box(group,0,.055,.16,2.2,.16,.24,MAT.metal);
    const slab=box(group,0,1.48,.23,1.86,2.7,.12,MAT.rust);
    for(let y=.32;y<1.9;y+=.43){box(group,0,y,.305,1.72,.055,.035,MAT.metal);for(const x of [-.77,.77])sphere(group,x,y,.34,.034,MAT.yellow);}
    box(group,0,.35,.32,1.72,.24,.045,MAT.dark);box(group,0,1.18,.34,1.72,.06,.04,MAT.dark);
    box(group,0,2.23,.31,1.36,.88,.075,MAT.dark);box(group,0,2.23,.36,1.22,.74,.035,MAT.metal);
    for(let x=-.52;x<=.53;x+=.26)cylinder(group,x,2.23,.405,.026,.026,.73,MAT.rust,10);
    box(group,0,2.23,.405,1.22,.04,.045,MAT.rust);
    for(const y of [.38,1.33,2.52]){cylinder(group,-.91,y,.35,.075,.075,.26,MAT.metal,14,[0,0,Math.PI/2]);sphere(group,-.91,y,.49,.045,MAT.yellow);}
    box(group,.69,1.46,.39,.22,.38,.11,MAT.dark);cylinder(group,.68,1.45,.47,.055,.055,.11,MAT.yellow,12,[Math.PI/2,0,0]);
    box(group,-.68,.75,.36,.18,.38,.06,MAT.dark);
    const tri=new THREE.Shape();tri.moveTo(-.28,-.2);tri.lineTo(.28,-.2);tri.lineTo(0,.28);tri.closePath();
    const triGeo=new THREE.ShapeGeometry(tri);
    const sign=new THREE.Mesh(triGeo,new THREE.MeshStandardMaterial({color:0xe5bb42,roughness:.62,metalness:.08,side:THREE.DoubleSide}));sign.position.set(0,.88,.39);group.add(sign);
    const warningStroke=new THREE.Mesh(new THREE.EdgesGeometry(triGeo),new THREE.LineBasicMaterial({color:0x24211a}));warningStroke.position.copy(sign.position);warningStroke.position.z+=.006;group.add(warningStroke);
    box(group,0,.53,.405,.11,.08,.035,MAT.dark);
    for(const x of [-.88,.88])for(const y of [.18,2.78])sphere(group,x,y,.34,.04,MAT.yellow);
    box(group,0,-.07,.32,2.15,.12,.42,MAT.dark);
    sphere(group,.82,2.94,.24,.055,new THREE.MeshStandardMaterial({color:0xff3737,emissive:0xff1111,emissiveIntensity:2.4}));
    const statusLight=new THREE.PointLight(0xff2525,1.5,3,2);statusLight.position.set(.82,2.93,.72);group.add(statusLight);
    slab.castShadow=true;slab.receiveShadow=true;
    return addInteractable(group,label,action,4.6);
  }
  function addIndustrialDetails(parent){
    for(const x of [-5.45,-4.15,4.15,5.45]){
      box(parent,x,2.15,-5.28,.12,4.05,.18,MAT.metal);
      for(const y of [.32,1.95,3.7])sphere(parent,x,y,-5.16,.055,MAT.yellow);
    }
    for(const side of [-1,1]){
      for(const y of [3.55,3.78])cylinder(parent,side*5.58,y,-.15,.052,.052,9.5,MAT.rust,12,[Math.PI/2,0,0]);
      for(let z=-4.4;z<=4.5;z+=1.5)box(parent,side*5.49,3.34,z,.12,.12,.16,MAT.dark);
    }
    for(const z of [-4.3,-1.6,1.2,4.0]){box(parent,0,4.34,z,11.2,.13,.2,MAT.metal);box(parent,0,4.24,z,11.2,.035,.26,MAT.dark);}
    box(parent,.4,.018,-.45,2.2,.035,.32,MAT.dark);
    for(let i=0;i<13;i++)box(parent,-.58+i*.16,.043,-.45,.025,.018,.28,MAT.metal);
    const puddleMat=new THREE.MeshPhysicalMaterial({color:0x424447,roughness:.16,metalness:.18,transparent:true,opacity:.36,clearcoat:1,clearcoatRoughness:.08,depthWrite:false});
    for(const p of [[-3.8,.012,2.8,1.05,.48],[2.6,.014,-.3,1.3,.56],[-.6,.013,-3.0,.75,.32]]){
      const puddle=new THREE.Mesh(new THREE.CircleGeometry(1,36),puddleMat);puddle.rotation.x=-Math.PI/2;puddle.position.set(p[0],p[1],p[2]);puddle.scale.set(p[3],p[4],1);parent.add(puddle);
    }
    const cableCurve=new THREE.CatmullRomCurve3([new THREE.Vector3(5.55,3.8,-4.5),new THREE.Vector3(5.25,3.35,-3.95),new THREE.Vector3(5.45,2.75,-3.4),new THREE.Vector3(5.5,2.45,-2.9)]);
    parent.add(new THREE.Mesh(new THREE.TubeGeometry(cableCurve,28,.026,8,false),MAT.dark));
    for(let i=0;i<14;i++){const stripe=box(parent,-4.9+i*.7,.16,-5.22,.34,.12,.035,i%2?MAT.yellow:MAT.dark);stripe.rotation.z=-.12;}
    sphere(parent,0,3.55,-4.94,.13,new THREE.MeshStandardMaterial({color:0xff4945,emissive:0xff1717,emissiveIntensity:3.5}));
    const beaconLight=new THREE.PointLight(0xff2029,3.4,12,1.6);beaconLight.position.set(0,3.55,-4.2);parent.add(beaconLight);redLights.push({light:beaconLight,phase:1.2});
  }

  function createRoom(stage){
    clearWorld();worldGroup=new THREE.Group();scene.add(worldGroup);
    // Ground, rough concrete shell and reinforced ceiling.
    const floor=new THREE.Mesh(new THREE.PlaneGeometry(12,11),MAT.floor);floor.rotation.x=-Math.PI/2;floor.position.set(0,0,0);worldGroup.add(floor);
    // Full concrete back wall closes the cell and gives the lights a surface to reveal.
    box(worldGroup,0,2.22,-5.72,12,4.48,.42,MAT.wall);
    box(worldGroup,0,2.2,-5.55,12,.38,.45,MAT.wall);box(worldGroup,-6,2.2,0,.42,4.8,11,MAT.wall);box(worldGroup,6,2.2,0,.42,4.8,11,MAT.wall);box(worldGroup,0,4.55,0,12,.35,11,MAT.dark);
    // Wall seams / floor drain details.
    for(let x=-5;x<=5;x+=1.25){box(worldGroup,x,2.2,-5.31,.025,4.0,.012,MAT.dark);}
    for(let z=-4.8;z<=4.8;z+=1.2){box(worldGroup,-5.72,.02,z,.015,.025,.8,MAT.metal);}
    addIndustrialDetails(worldGroup);makeLamp(worldGroup,-3.8,3.9,-2.8);makeLamp(worldGroup,3.7,3.9,1.2);makeLamp(worldGroup,0,4.0,-4.65);addDustField(worldGroup);
    // Ceiling pipes.
    for(let x of [-4.7,-4.35])cylinder(worldGroup,x,4.04,0,.075,.075,9,MAT.rust,10,[Math.PI/2,0,0]);
    // Warning graphics as physical sign strips.
    for(let i=0;i<4;i++){const stain=box(worldGroup,-5.75,2.25,-3.5+i*.5,.018,.14,.13,MAT.red);stain.rotation.z=(i%2?-.35:.25);}
    // Stage-specific props and interaction objects.
    if(stage===99){
      const title=box(worldGroup,-1.7,2.5,-5.28,3.4,.45,.025,MAT.red);title.rotation.z=-.04;
    }
    if(stage===1){
      // Cell bars and cot.
      for(let x=-2.2;x<=-.8;x+=.23)cylinder(worldGroup,x,1.35,-3.95,.035,.035,2.7,MAT.metal,8);
      box(worldGroup,-1.5,2.72,-3.95,1.65,.08,.13,MAT.metal);
      box(worldGroup,-3.15,.5,-1.45,1.9,.32,2.1,MAT.dark);box(worldGroup,-3.15,.72,-1.45,1.8,.12,2,MAT.rust);addCollider(-3.15,-1.45,1.7,1.8);
      // Detailed, physically based antique key with ring bow, teeth and a broad invisible pickup collider.
      const keyGroup=new THREE.Group();keyGroup.position.set(-2.9,.91,-1.4);worldGroup.add(keyGroup);
      const keyRust=new THREE.MeshStandardMaterial({color:0x9a6a42,metalness:.72,roughness:.43,map:rustTex,normalMap:metalNormal,roughnessMap:metalRough});
      const keySteel=new THREE.MeshStandardMaterial({color:0xb7a17b,metalness:.88,roughness:.29});
      const bow=new THREE.Mesh(new THREE.TorusGeometry(.105,.024,10,32),keySteel);bow.rotation.x=Math.PI/2;bow.position.set(-.09,.025,0);keyGroup.add(bow);
      const bowInner=new THREE.Mesh(new THREE.TorusGeometry(.055,.009,8,24),keyRust);bowInner.rotation.x=Math.PI/2;bowInner.position.set(-.09,.027,0);keyGroup.add(bowInner);
      const keyShaft=cylinder(keyGroup,.19,.025,0,.029,.026,.47,keyRust,20,[0,0,Math.PI/2]);
      cylinder(keyGroup,.405,.025,0,.047,.047,.075,keySteel,18,[0,0,Math.PI/2]);
      box(keyGroup,.30,.025,-.055,.065,.065,.075,keyRust);
      box(keyGroup,.345,.025,-.055,.075,.065,.075,keySteel);
      box(keyGroup,.285,.025,.052,.06,.065,.07,keyRust);
      box(keyGroup,.36,.025,.052,.06,.065,.07,keySteel);
      for(let i=0;i<5;i++){const nick=box(keyGroup,-.01+i*.075,.052,.03,.012,.009,.055,i%2?keySteel:keyRust);nick.rotation.y=.12*i;}
      const keyGlow=new THREE.PointLight(0xffbd77,.14,1.05,2);keyGlow.position.set(-.05,.18,0);keyGroup.add(keyGlow);
      const keyHitbox=new THREE.Mesh(new THREE.SphereGeometry(.31,16,12),new THREE.MeshBasicMaterial({transparent:true,opacity:0,colorWrite:false,depthWrite:false}));
      keyHitbox.position.set(.14,.02,0);keyGroup.add(keyHitbox);
      let isCollected=false;
      addInteractable(keyGroup,'التقط مفتاح الزنزانة',()=>{
        if(isCollected||state.stageData.hasKey)return;
        isCollected=true;state.stageData.hasKey=true;keyHitbox.visible=false;keyGroup.visible=false;
        interactables=interactables.filter(item=>item!==keyGroup);state.target=null;$('interact').classList.remove('show');
        state.inventory=Array.from(new Set([...(state.inventory||[]),'مفتاح الزنزانة']));updateInventoryUI();
        toast('تم التقاط مفتاح الزنزانة');setObjective('افحص العلامات الثلاث حول الزنزانة للحصول على شفرة القفل.');
        sfx(720,.055,'triangle',.14);setTimeout(()=>sfx(185,.13,'triangle',.16),65);
      },4.8);
      // Three wall marks must be examined before the code pad can be used.
      const cluePositions=[[-3.15,1.55,-5.27],[-.35,2.06,-5.27],[2.45,1.48,-5.27]];
      const clueDigits=['4','1','7'];
      cluePositions.forEach((p,i)=>{
        const clueGroup=new THREE.Group();clueGroup.position.set(p[0],p[1],p[2]);worldGroup.add(clueGroup);
        const chalk=new THREE.MeshStandardMaterial({color:0xd8cbb0,roughness:.98,metalness:0,emissive:0x241f18,emissiveIntensity:.08});
        box(clueGroup,0,0,0,.49,.37,.045,MAT.dark);
        const digit=clueDigits[i];
        if(digit==='4'){box(clueGroup,-.08,.02,.035,.045,.27,.018,chalk);box(clueGroup,.06,-.065,.035,.045,.16,.018,chalk);box(clueGroup,0,-.045,.045,.24,.04,.018,chalk);}
        if(digit==='1'){box(clueGroup,.04,0,.035,.045,.29,.018,chalk);box(clueGroup,-.02,.13,.035,.11,.04,.018,chalk);}
        if(digit==='7'){box(clueGroup,0,.13,.035,.25,.04,.018,chalk);const stroke=box(clueGroup,.07,-.015,.035,.045,.26,.018,chalk);stroke.rotation.z=.32;}
        const screwMat=MAT.metal;for(const x of [-.19,.19])for(const y of [-.13,.13])sphere(clueGroup,x,y,.04,.018,screwMat);
        addInteractable(clueGroup,'افحص العلامة '+(i+1),()=>{
          if(state.stageData.clues.includes(i))return;
          state.stageData.clues.push(i);state.inventory=Array.from(new Set([...(state.inventory||[]),'علامة '+(i+1)]));updateInventoryUI();
          sfx(360+i*65,.07,'triangle',.12);toast('تم تسجيل العلامة '+(i+1)+' · '+state.stageData.clues.length+'/3');
          if(state.stageData.clues.length===3){toast('ترتيب العلامات يعطي شفرة القفل: 417');setObjective('أدخل الشفرة التي اكتشفتها، ثم استخدم مفتاح الزنزانة.');}
        },5.2);
      });
      const keypad=box(worldGroup,1.2,1.55,-5.23,.48,.65,.12,MAT.dark);
      addInteractable(keypad,'لوحة الأرقام',()=>{
        if(!state.stageData.hasKey){toast('تحتاج إلى مفتاح الزنزانة أولاً');return;}
        if(state.stageData.clues.length<3){toast('افحص العلامات الثلاث قبل محاولة فتح القفل');return;}
        openCodeModal('417','أدخل الشفرة التي جمعتها من العلامات',()=>{state.stageData.codeOK=true;state.progress.codeOne='417';saveProgress();toast('تم قبول الشفرة');setObjective('استخدم المفتاح لفتح باب الزنزانة.');sfx(740,.2,'sine');});
      });
      makeDoor(worldGroup,'باب الزنزانة',()=>{if(!state.stageData.hasKey){toast('الباب مقفل. ابحث عن المفتاح.');return;}if(!state.stageData.codeOK){toast('أدخل الرمز أولاً.');return;}winStage();});
      addCollider(0,-2.6,1.5,1.1);
    }
    if(stage===2){
      // Gear mechanism and cage.
      for(let i=0;i<3;i++){const x=-2.5+i*2.5;const gear=cylinder(worldGroup,x,1.65,-2.3,.68,.68,.18,MAT.metal,24,[Math.PI/2,0,0]);gear.rotation.z=.1*i;for(let a=0;a<10;a++){const an=a*Math.PI/5;box(worldGroup,x+Math.cos(an)*.65,1.65+Math.sin(an)*.65,-2.3,.17,.17,.22,MAT.rust);}}
      const cage=new THREE.Group();cage.position.set(0,0,-3.75);worldGroup.add(cage);box(cage,0,.15,0,1.8,.25,1.6,MAT.dark);for(let x=-.8;x<=.81;x+=.26)cylinder(cage,x,1.1,0,.035,.035,2.1,MAT.metal,8);for(let z=-.7;z<=.71;z+=.28)cylinder(cage,-.82,1.1,z,.035,.035,2.1,MAT.metal,8,[0,0,Math.PI/2]);sphere(cage,0,.95,.25,.22,MAT.skin);box(cage,0,.55,.25,.42,.7,.32,MAT.cloth);
      const cageGate=box(worldGroup,0,1.0,-2.88,1.7,1.95,.08,MAT.rust);for(let x=-.7;x<=.71;x+=.28)box(cageGate,x,0,.055,.045,1.9,.05,MAT.metal);
      const cageCollider={id:'cageGate',x:0,z:-2.88,w:1.8,d:.16};colliders.push(cageCollider);
      addInteractable(cageGate,'افتح قفص الرهينة',()=>{if(!state.stageData.leversDone){toast('أوقف التروس أولاً');return;}if(state.stageData.cageOpened){toast('القفص مفتوح');return;}state.stageData.cageOpened=true;cageGate.visible=false;colliders=colliders.filter(b=>b!==cageCollider);setObjective('أنقذت الرهينة. استخدم باب الخروج.');toast('تم تحرير الرهينة!');sfx(520,.25,'triangle');});
      const levers=[];for(let i=0;i<3;i++){const x=-2.3+i*2.3;const base=box(worldGroup,x,.85,-.7,.42,.85,.3,MAT.rust);const handle=cylinder(worldGroup,x,1.5,-.7,.075,.075,.95,MAT.metal,10,[0,0,-.2]);levers.push(handle);addInteractable(handle,`اسحب الرافعة ${i+1}`,()=>pullLever(i+1,handle),3.2);}
      makeDoor(worldGroup,'باب الخروج',()=>{if(!state.stageData.leversDone||!state.stageData.cageOpened){toast('أوقف التروس وافتح القفص لإنقاذ الرهينة أولاً');return;}winStage();});
    }
    if(stage===3){
      for(let x of [-1.85,0,1.85]){box(worldGroup,x,1.45,-3.8,.95,2.8,.16,MAT.metal);box(worldGroup,x,2.85,-3.72,.8,.08,.08,MAT.rust);}box(worldGroup,0,1.45,-3.67,5.1,2.9,.025,MAT.glass);const glassCollider={id:'stage3glass',x:0,z:-3.67,w:5.1,d:.08};colliders.push(glassCollider);
      const fusePositions=[[-3.2,.2,-.2],[0,.2,-1.5],[3.2,.2,.5]];
      fusePositions.forEach((p,i)=>{const fuse=box(worldGroup,p[0],p[1],p[2],.25,.22,.18,MAT.yellow);const glow=new THREE.PointLight(0xffc84a,.65,2);glow.position.set(p[0],p[1]+.2,p[2]);worldGroup.add(glow);addInteractable(fuse,`اجمع البطارية ${i+1}`,()=>{if(state.stageData.fuses[i]){toast('جمعت هذه البطارية');return;}state.stageData.fuses[i]=true;fuse.visible=false;glow.visible=false;sfx(550,.12,'sine');const count=state.stageData.fuses.filter(Boolean).length;setObjective(`اجمع البطاريات الثلاث. (${count}/3)`);toast(`بطارية ${count} من 3`);});});
      const panel=box(worldGroup,4.8,1.4,-2.9,.35,.9,.15,MAT.dark);box(worldGroup,4.59,1.58,-2.8,.05,.22,.05,MAT.red);addInteractable(panel,'لوحة الكهرباء',()=>{if(state.stageData.fuses.filter(Boolean).length<3){toast('تحتاج إلى البطاريات الثلاث');return;}state.stageData.power=true;colliders=colliders.filter(b=>b.id!=='stage3glass');toast('عادت الكهرباء وارتفعت البوابة');sfx(330,.3,'sawtooth');setObjective('البوابة مفتوحة. اتجه إلى باب الخروج.');});
      makeDoor(worldGroup,'بوابة الخروج',()=>{if(!state.stageData.power){toast('شغّل لوحة الكهرباء أولاً');return;}winStage();});
    }
    if(stage===4){
      // Final chamber, numbered floor tiles, main steel door.
      for(let i=0;i<6;i++){const x=-3.2+i*1.28;const tile=box(worldGroup,x,.055,.25,.95,.11,1.15,i%2?MAT.dark:MAT.rust);tile.userData.tile=i+1;}
      const finalPanel=box(worldGroup,-2.25,1.55,-5.22,.65,.85,.14,MAT.dark);box(worldGroup,-2.25,1.82,-5.13,.36,.08,.05,MAT.yellow);
      addInteractable(finalPanel,'لوحة الرمز النهائي',()=>{const finalCode=(state.progress.codeOne||'417')+(state.progress.codeThree||'583');openCodeModal(finalCode,'أدخل الشيفرة المجمعة من الاختبارات السابقة',()=>{state.stageData.finalOK=true;toast('تم فتح القفل الرئيسي');sfx(760,.4,'triangle');setObjective('الباب مفتوح. اقترب منه لإنهاء الاختبار.');});});
      makeDoor(worldGroup,'باب الهروب الرئيسي',()=>{if(!state.stageData.finalOK){toast('أدخل الرمز النهائي أولاً');return;}winStage();});
      const hostage= new THREE.Group();hostage.position.set(2.6,0,-3.8);worldGroup.add(hostage);sphere(hostage,0,1.45,0,.22,MAT.skin);box(hostage,0,.78,0,.45,.9,.35,MAT.cloth);cylinder(hostage,-.3,.88,0,.045,.045,.8,MAT.rust,8,[0,0,.3]);
    }
    // Exit sign and floor grate.
    const sign=box(worldGroup,0,3.65,-5.22,1.3,.22,.04,MAT.red);sign.name='SAW emergency';
  }

  function initThree(){
    const canvas=$('view');
    try{
      renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance',precision:'highp'});
      renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.28;
      renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
      rendererReady=true;scene=new THREE.Scene();scene.background=new THREE.Color(0x11100f);scene.fog=new THREE.FogExp2(0x171310,.018);
      camera=new THREE.PerspectiveCamera(70,innerWidth/innerHeight,.05,55);camera.position.set(0,1.65,3.6);scene.add(camera);
      ambient=new THREE.HemisphereLight(0xc4d2df,0x403026,.82);scene.add(ambient);
      const fillLight=new THREE.DirectionalLight(0x9aabbc,.72);fillLight.position.set(-3,7,4);scene.add(fillLight);
      const warmFill=new THREE.PointLight(0xffbd82,2.0,17,1.55);warmFill.position.set(0,3.4,-3.6);scene.add(warmFill);
      const redFill=new THREE.PointLight(0xff2635,1.65,17,1.55);redFill.position.set(0,3.8,-2.5);scene.add(redFill);
      // A separate showroom lighting rig keeps the outfit readable without washing out dark stages.
      prepKeyLight=new THREE.SpotLight(0xe9dbc8,0,12,Math.PI/4,.56,1.25);
      prepKeyLight.position.set(2.25,4.65,2.85);prepKeyLight.castShadow=true;prepKeyLight.shadow.mapSize.set(768,768);
      prepKeyTarget=new THREE.Object3D();prepKeyTarget.position.set(.65,1.2,.55);
      scene.add(prepKeyLight,prepKeyTarget);prepKeyLight.target=prepKeyTarget;
      prepRimLight=new THREE.PointLight(0x9bb7d4,0,7,1.65);
      prepRimLight.position.set(-1.35,2.55,-.65);scene.add(prepRimLight);
      flashlight=new THREE.SpotLight(0xfff0d7,48,32,Math.PI/6,.42,1.15);flashlight.position.set(0,0,0);flashlight.castShadow=true;flashlight.shadow.mapSize.set(1024,1024);flashlight.shadow.camera.near=.25;flashlight.shadow.camera.far=32;flashlight.shadow.bias=-.00012;
      flashlightTarget=new THREE.Object3D();flashlightTarget.position.set(0,0,-1);camera.add(flashlight);camera.add(flashlightTarget);flashlight.target=flashlightTarget;
      flashlightFill=new THREE.PointLight(0xffe2bf,2.2,7,1.8);flashlightFill.position.set(0,0,-.72);camera.add(flashlightFill);
      // Detailed first-person flashlight and gloved hand.
      viewModel=new THREE.Group();viewModel.position.set(-.37,-.49,-.78);viewModel.rotation.set(.08,-.16,-.08);viewModel.scale.setScalar(.68);camera.add(viewModel);
      fpGloveMaterial=new THREE.MeshStandardMaterial({color:0x252729,roughness:.92});
      fpSleeveMaterial=new THREE.MeshStandardMaterial({color:0x171e1c,roughness:.97});
      const cuff=box(viewModel,.04,-.08,.05,.30,.22,.38,fpSleeveMaterial);cuff.rotation.z=-.18;
      const wrist=cylinder(viewModel,-.01,.00,-.14,.105,.12,.28,fpGloveMaterial,18,[0,0,Math.PI/2]);
      const palm=sphere(viewModel,-.01,.015,-.29,.145,fpGloveMaterial);palm.scale.set(1.15,.7,1.28);
      for(let f=0;f<4;f++){const fx=-.105+f*.068;cylinder(viewModel,fx,.045,-.43,.032,.029,.19,fpGloveMaterial,10,[Math.PI/2,0,0]);sphere(viewModel,fx,.045,-.53,.033,fpGloveMaterial);}
      cylinder(viewModel,.11,.005,-.34,.042,.035,.19,fpGloveMaterial,12,[0,0,-.8]);
      fpTorchBodyMaterial=new THREE.MeshStandardMaterial({color:0x78807e,roughness:.65,metalness:.62});
      fpTorchHeadMaterial=new THREE.MeshStandardMaterial({color:0x6d7472,roughness:.52,metalness:.8});
      fpTorchGripMaterial=new THREE.MeshStandardMaterial({color:0x987f5d,roughness:.68,metalness:.42});
      cylinder(viewModel,-.055,.045,-.62,.067,.074,.48,fpTorchBodyMaterial,20,[Math.PI/2,0,0]);
      cylinder(viewModel,-.055,.045,-.44,.072,.072,.19,fpTorchGripMaterial,20,[Math.PI/2,0,0]);
      cylinder(viewModel,-.055,.045,-.86,.12,.085,.15,fpTorchHeadMaterial,24,[Math.PI/2,0,0]);
      fpLensMaterial=new THREE.MeshStandardMaterial({color:0xffd58b,emissive:0xffd58b,emissiveIntensity:1.5,roughness:.18,metalness:.05});
      cylinder(viewModel,-.055,.045,-.95,.093,.093,.035,fpLensMaterial,24,[Math.PI/2,0,0]);
      for(let i=0;i<2;i++)cylinder(viewModel,-.055,.045,-.73+i*.08,.081,.081,.018,fpTorchHeadMaterial,20,[Math.PI/2,0,0]);
      fpBadge=box(viewModel,.13,-.12,-.08,.075,.07,.025,new THREE.MeshStandardMaterial({color:0xb63a40,metalness:.2,roughness:.6}));
      fpBadge.visible=false;
      applyLoadoutToViewModel();
      clock=new THREE.Clock();raycaster=new THREE.Raycaster();resizeRenderer();
      window.addEventListener('resize',resizeRenderer,{passive:true});
      return true;
    }catch(error){rendererReady=false;$('loadError').textContent='تعذّر تشغيل WebGL. جرّب Safari أو Chrome حديثاً.';console.error(error);return false;}
  }
  function resizeRenderer(){if(!rendererReady)return;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();setQuality(state.settings.quality);renderer.setSize(innerWidth,innerHeight,false);composer?.setSize(innerWidth,innerHeight);}
  async function enableBloom(){
    if(postMode==='on'||!rendererReady)return;
    try{
      const [{EffectComposer},{RenderPass},{UnrealBloomPass}]=await Promise.all([
        import('https://cdn.jsdelivr.net/npm/three@0.164.1/examples/jsm/postprocessing/EffectComposer.js'),
        import('https://cdn.jsdelivr.net/npm/three@0.164.1/examples/jsm/postprocessing/RenderPass.js'),
        import('https://cdn.jsdelivr.net/npm/three@0.164.1/examples/jsm/postprocessing/UnrealBloomPass.js')
      ]);
      if(state.settings.quality!=='high')return;
      composer=new EffectComposer(renderer);composer.addPass(new RenderPass(scene,camera));bloomPass=new UnrealBloomPass(new THREE.Vector2(innerWidth,innerHeight),.22,.48,.88);composer.addPass(bloomPass);postMode='on';composer.setSize(innerWidth,innerHeight);
    }catch(err){postMode='unavailable';console.warn('Bloom disabled; continuing with ACES and CSS vignette.',err);}
  }
  function setQuality(level){
    state.settings.quality=level;
    const ratio=level==='low'?.85:level==='high'?Math.min(window.devicePixelRatio||1,2):Math.min(window.devicePixelRatio||1,1.35);
    renderer?.setPixelRatio(ratio);
    document.body.dataset.graphicsQuality=level;
    document.body.dataset.rendererPixelRatio=String(ratio);
    if(scene)scene.fog.density=level==='low'?.032:level==='high'?.014:.021;
    if(renderer){renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=level==='high'?1.42:1.22;renderer.shadowMap.enabled=level!=='low';}
    if(level==='high'){if(postMode==='off')enableBloom();}else if(composer){composer.dispose();composer=null;bloomPass=null;postMode='off';}
  }

  function intersects(x,z,boxData,radius=.28){return x>boxData.x-boxData.w/2-radius&&x<boxData.x+boxData.w/2+radius&&z>boxData.z-boxData.d/2-radius&&z<boxData.z+boxData.d/2+radius;}
  function canMove(x,z){if(x<-5.55||x>5.55||z<-5.12||z>5.12)return false;for(const b of colliders){if(intersects(x,z,b))return false;}return true;}
  function movePlayer(dt){
    const k=state.keys;let ix=state.move.x,iz=state.move.z;
    if(k.has('w')||k.has('arrowup'))iz-=1;if(k.has('s')||k.has('arrowdown'))iz+=1;if(k.has('a'))ix-=1;if(k.has('d'))ix+=1;
    const len=Math.hypot(ix,iz);if(len>1){ix/=len;iz/=len;}
    if(!len){moving=false;return;}moving=true;
    const speed=(k.has('shift')?2.85:1.9)*dt,sin=Math.sin(state.yaw),cos=Math.cos(state.yaw);
    const dx=(ix*cos+iz*sin)*speed,dz=(iz*cos-ix*sin)*speed;
    if(canMove(player.x+dx,player.z))player.x+=dx;
    if(canMove(player.x,player.z+dz))player.z+=dz;
    if(gameAvatar){gameAvatar.position.set(player.x,0,player.z);gameAvatar.rotation.y=Math.PI+state.yaw;}
  }
  function updateCamera(t){
    const yaw=state.yaw,pitch=state.pitch,distance=3.65,side=.46;
    const breathing=moving?Math.sin(t*9)*.025:Math.sin(t*1.45)*.014;
    camera.position.set(
      player.x+Math.sin(yaw)*distance+Math.cos(yaw)*side,
      2.28+breathing+pitch*1.05,
      player.z+Math.cos(yaw)*distance-Math.sin(yaw)*side
    );
    camera.lookAt(player.x-Math.sin(yaw)*.55,1.38-pitch*.35,player.z-Math.cos(yaw)*.55);
    document.body.dataset.cameraMode='third-person';document.body.dataset.cameraYaw=yaw.toFixed(3);
    if(gameAvatar){
      gameAvatar.position.set(player.x,Math.sin(t*2.1)*.014,player.z);
      gameAvatar.rotation.y=Math.PI+yaw;
      if(gameRig?.parts){
        const sway=moving?Math.sin(t*10)*.025:Math.sin(t*1.8)*.009;
        gameRig.parts.torso.position.y=1.34+sway;
        gameRig.parts.head.position.y=2.03+sway;
        gameRig.parts.flashlightSpot.intensity=gameRig.externalSpot?0:(state.flashlight?(7+40*Math.max(0,state.battery/100)):0);
        gameRig.parts.softFill.intensity=state.flashlight?(.15+1.1*Math.max(0,state.battery/100)):0;
      }
      if(gameRig?.externalSpot)gameRig.externalSpot.intensity=state.flashlight?(8+42*Math.max(0,state.battery/100)):0;
    }
    viewModel.visible=false;flashlight.intensity=0;if(flashlightFill)flashlightFill.intensity=0;
    document.body.dataset.cameraMode='third-person';
    document.body.dataset.playerPosition=`${player.x.toFixed(2)},${player.z.toFixed(2)}`;
  }

  function lookAtTarget(){
    if(state.screen!=='game'||state.phase!=='playing')return;
    raycaster.setFromCamera(new THREE.Vector2(0,0),camera);const hits=raycaster.intersectObjects(interactables,true);let found=null;
    for(const hit of hits){let o=hit.object;while(o&& !o.userData.action)o=o.parent;if(o&&hit.distance<=(o.userData.range||3.5)){found=o;break;}}
    state.target=found;$('interact').classList.toggle('show',!!found);$('interact').textContent=found?found.userData.interactLabel:'تفاعل';
  }
  function doInteract(){
    const now=performance.now();if(state.interactionLocked||state.phase!=='playing'||now-lastInteractionAt<200)return;
    const target=state.target;if(!target||target.userData.disabled||!target.visible){toast('وجّه النظر نحو شيء يمكنك التفاعل معه');return;}
    state.interactionLocked=true;lastInteractionAt=now;
    try{if(typeof target.userData.action==='function')target.userData.action();sfx(250,.07,'square',.12);}
    catch(error){console.error('Interaction failed:',error);toast('تعذر تنفيذ التفاعل، حاول مرة أخرى.');}
    finally{setTimeout(()=>{state.interactionLocked=false;},220);}
  }

  function stageBrief(stage){
    if(Number(stage)>(Number(state.progress.unlocked)||1)){toast('هذا الاختبار لم يُفتح بعد');return;}
    if(lobbyAvatar)lobbyAvatar.visible=false;if(gameAvatar)gameAvatar.visible=false;
    document.querySelectorAll('.screen').forEach(el=>el.classList.remove('active'));
    state.screen='game';document.body.dataset.cameraMode='third-person';document.body.dataset.gamePhase='brief';
    state.stage=stage;state.seconds=STAGES[stage].time;state.initialSeconds=state.seconds;state.stageData={hasKey:false,codeOK:false,clues:[],levers:[],leversDone:false,fuses:[false,false,false],power:false,finalOK:false};state.inventory=[];updateInventoryUI();
    player={x:0,z:1.15};state.yaw=0;state.pitch=0;state.battery=100;state.flashlight=true;state.phase='brief';tensionBeatSecond=-1;applyLoadoutToViewModel();
    createRoom(stage);if(lobbyAvatar)lobbyAvatar.visible=false;buildGameAvatar();$('stageName').textContent=`${stage} — ${STAGES[stage].name}`;setObjective(STAGES[stage].objective);$('batteryText').textContent='100%';$('batteryFill').style.width='100%';$('flashToggle').classList.remove('off');updateHUD();
    $('modalRoot').classList.remove('active');
    $('gameUI').classList.add('active');
    initAudio();
    toast('استعد. يبدأ الاختبار بعد 3 ثوانٍ.');
    startCountdown();
    state.progress.codeOne=state.progress.codeOne||'';state.progress.codeThree=state.progress.codeThree||'';
  }
  function startCountdown(){cancelTimers();state.phase='countdown';document.body.dataset.gamePhase='countdown';let count=3;toast(`يبدأ الاختبار بعد ${count}`);state.countdownInterval=setInterval(()=>{count--;if(count>0){toast(`يبدأ الاختبار بعد ${count}`);sfx(260,.08);}else{clearInterval(state.countdownInterval);state.countdownInterval=null;state.phase='playing';document.body.dataset.gamePhase='playing';state.lastSecond=performance.now();sfx(540,.2,'triangle');}},1000);}
  function cancelTimers(){if(state.countdownTimer){clearTimeout(state.countdownTimer);state.countdownTimer=null;}if(state.countdownInterval){clearInterval(state.countdownInterval);state.countdownInterval=null;}if(window.speechSynthesis)window.speechSynthesis.cancel();if(voiceActive){voiceActive=false;if(musicGain&&audioCtx)musicGain.gain.setTargetAtTime(state.settings.music/100*.22,audioCtx.currentTime,.1);}}
  function pauseGame(){if(state.phase!=='playing'&&state.phase!=='countdown')return;state.paused=true;state.phase='paused';document.body.dataset.gamePhase='paused';cancelTimers();$('modalRoot').classList.add('active');$('modalRoot').innerHTML='<div class="panel"><h2>إيقاف مؤقت</h2><p>توقف الوقت أثناء الإيقاف.</p><div class="modal-actions"><button id="resumeGame" class="btn primary">متابعة</button><button id="backMenu" class="btn secondary">القائمة الرئيسية</button></div></div>';$('resumeGame').onclick=()=>{$('modalRoot').classList.remove('active');state.paused=false;state.phase='playing';document.body.dataset.gamePhase='playing';state.lastSecond=performance.now();};$('backMenu').onclick=()=>{cancelTimers();state.paused=false;$('modalRoot').classList.remove('active');$('gameUI').classList.remove('active');showScreen('lobby');};}
  function openCodeModal(correct,title,onCorrect){
    const root=$('modalRoot');root.classList.add('active');root.innerHTML=`<div class="panel"><h2>${title}</h2><p>أدخل الأرقام ثم اضغط تأكيد.</p><input id="puzzleCode" class="code-input" inputmode="numeric" autocomplete="off" maxlength="6" aria-label="رمز القفل"><div class="modal-actions"><button id="submitCode" class="btn primary">تأكيد الرمز</button><button id="cancelCode" class="btn secondary">إلغاء</button></div><p id="codeError" class="hint"></p></div>`;
    $('submitCode').onclick=()=>{if($('puzzleCode').value.trim()===correct){root.classList.remove('active');onCorrect();}else{$('codeError').textContent='الرمز غير صحيح. حاول مرة أخرى.';sfx(110,.16,'sawtooth');}};
    $('cancelCode').onclick=()=>root.classList.remove('active');
  }
  function pullLever(number,handle){
    if(state.stageData.leversDone){toast('الآلة متوقفة بالفعل');return;}
    const expected=[3,1,2][state.stageData.levers.length];
    if(number!==expected){state.stageData.levers=[];toast('ترتيب خاطئ! تمت إعادة ضبط الرافعات.');sfx(90,.25,'sawtooth');return;}
    state.stageData.levers.push(number);handle.rotation.z=-.75;sfx(190,.2,'square');toast(`رافعة ${number} صحيحة (${state.stageData.levers.length}/3)`);
    if(state.stageData.levers.length===3){state.stageData.leversDone=true;setObjective('القفص توقف. افتح القفص ثم اخرج.');toast('توقفت الآلة وارتفع القفص!');}
  }
  function winStage(){
    cancelTimers();const wasCompleted=(state.progress.completed||[]).includes(state.stage);state.phase='won';document.body.dataset.gamePhase='won';state.progress.completed=Array.from(new Set([...(state.progress.completed||[]),state.stage]));state.progress.unlocked=Math.max(state.progress.unlocked||1,Math.min(4,state.stage+1));state.unlocked=state.progress.unlocked;state.selectedStage=state.progress.unlocked;try{localStorage.setItem(selectedStageKey,String(state.selectedStage));}catch{}
    if(state.stage===1)state.progress.codeOne='417';if(state.stage===3)state.progress.codeThree='583';
    if(!wasCompleted)state.progress.scrap=(state.progress.scrap||0)+25;
    saveProgress();updateLoadoutUI();sfx(660,.32,'triangle');
    const next=state.stage<4?`<button id="nextStage" class="btn primary">المرحلة التالية</button>`:'<button id="returnLobby" class="btn primary">العودة إلى اللوبي</button>';
    $('modalRoot').classList.add('active');$('modalRoot').innerHTML=`<div class="panel" style="text-align:center"><div class="eyebrow">TEST CLEARED</div><h2 style="color:#d6b98f;font-size:32px">نجحت في الاختبار</h2><p>الوقت المتبقي: ${formatTime(state.seconds)}</p><p>تم حفظ تقدمك وفتح المرحلة التالية.</p><div class="modal-actions">${next}<button id="retryStage" class="btn secondary">إعادة المرحلة</button></div></div>`;
    $('nextStage')?.addEventListener('click',()=>{$('modalRoot').classList.remove('active');stageBrief(state.stage+1);});$('returnLobby')?.addEventListener('click',()=>{$('modalRoot').classList.remove('active');$('gameUI').classList.remove('active');showScreen('lobby');});$('retryStage').onclick=()=>{$('modalRoot').classList.remove('active');stageBrief(state.stage);};
  }
  function loseStage(){cancelTimers();state.phase='lost';document.body.dataset.gamePhase='lost';sfx(65,.75,'sawtooth');$('modalRoot').classList.add('active');$('modalRoot').innerHTML=`<div class="panel" style="text-align:center"><div class="eyebrow">TIME EXPIRED</div><h2 style="font:54px Impact;color:#c42c32;letter-spacing:4px">GAME OVER</h2><p>انتهى الوقت قبل إكمال الاختبار.</p><div class="modal-actions"><button id="retryStage" class="btn primary">إعادة المرحلة</button><button id="loseLobby" class="btn secondary">العودة إلى اللوبي</button></div></div>`;$('retryStage').onclick=()=>{$('modalRoot').classList.remove('active');stageBrief(state.stage);};$('loseLobby').onclick=()=>{$('modalRoot').classList.remove('active');$('gameUI').classList.remove('active');showScreen('lobby');};}
  function updateHUD(){ $('timer').textContent=formatTime(state.seconds);$('timer').classList.toggle('urgent',state.seconds<=15);$('batteryText').textContent=`${Math.ceil(state.battery)}%`;$('batteryFill').style.width=`${state.battery}%`; }
  function updateInventoryUI(){const el=$('inventory');if(el)el.textContent=state.inventory.length?'المخزون: '+state.inventory.join(' · '):'المخزون: فارغ';}
  function formatTime(s){const n=Math.max(0,Math.ceil(s));return `${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;}

  function fillStageCards(){const grid=$('stageGrid');grid.innerHTML='';for(let i=1;i<=4;i++){const card=document.createElement('button');const unlocked=i<=(state.progress.unlocked||1);card.className='stage-card'+(unlocked?'':' locked')+(state.selectedStage===i?' selected-stage':'');card.disabled=!unlocked;card.innerHTML=`<strong>${i}. ${STAGES[i].name}</strong><small>${formatTime(STAGES[i].time)} · ${unlocked?'متاح للاختيار':'مقفل 🔒'}</small>`;card.onclick=()=>{updateSelectedStage(i);showScreen('lobby');};grid.appendChild(card);}}
  function resetProgress(){ $('modalRoot').classList.add('active');$('modalRoot').innerHTML='<div class="panel"><h2>إعادة ضبط التقدم؟</h2><p>سيتم إغلاق المراحل المفتوحة ومسح الشيفرات المحفوظة. هل أنت متأكد؟</p><div class="modal-actions"><button id="yesReset" class="btn danger">نعم، إعادة الضبط</button><button id="noReset" class="btn secondary">إلغاء</button></div></div>';$('yesReset').onclick=()=>{state.progress={unlocked:1,completed:[],codeOne:'',codeThree:'',scrap:0,ownedItems:[]};state.unlocked=1;state.selectedStage=1;saveProgress();try{localStorage.setItem(selectedStageKey,'1');}catch{}$('modalRoot').classList.remove('active');fillStageCards();updateLoadoutUI();toast('تمت إعادة ضبط التقدم');};$('noReset').onclick=()=>$('modalRoot').classList.remove('active');}

  // Screen navigation, preparation room and settings.
  $('skipIntro').onclick=()=>{localStorage.setItem('saw_intro_seen_v2','1');showScreen('lobby');updateLoadoutUI();};
  $('enterLobby').onclick=()=>{localStorage.setItem('saw_intro_seen_v2','1');showScreen('lobby');updateLoadoutUI();};
  $('play').onclick=()=>{stageBrief(state.selectedStage);$('briefStart')?.click();};
  $('selectTest').onclick=()=>{fillStageCards();showScreen('stageSelect');};
  $('stageBack').onclick=()=>showScreen('lobby');
  $('settings').onclick=()=>{updateSettingsUI();showScreen('settingsPanel');};
  $('settingsBack').onclick=()=>showScreen('lobby');
  $('credits').onclick=()=>showScreen('creditsPanel');
  $('prepCredits').onclick=()=>showScreen('creditsPanel');
  $('creditsBack').onclick=()=>showScreen('lobby');
  $('achievements').onclick=()=>{updateLoadoutUI();renderAchievements();};$('achievementsQuick').onclick=()=>{updateLoadoutUI();renderAchievements();};
  $('achievementsBack').onclick=()=>showScreen('lobby');
  $('store').onclick=()=>{updateLoadoutUI();showScreen('storePanel');};
  document.querySelectorAll('.store-unlock').forEach(el=>el.addEventListener('click',()=>{
    const item=el.dataset.unlock,price=Number(el.dataset.price)||0;
    if((state.progress.scrap||0)<price){toast('تحتاج إلى مزيد من القطع المعدنية');sfx(95,.12,'sawtooth');return;}
    state.progress.scrap-=price;state.progress.ownedItems=Array.from(new Set([...(state.progress.ownedItems||[]),item]));
    saveProgress();updateLoadoutUI();sfx(520,.12,'triangle');setTimeout(()=>sfx(155,.12,'square'),90);toast('تم فتح القطعة وتجهيزها من خزانة التخصيص');
  }));

  $('storeBack').onclick=()=>showScreen('lobby');
  $('copyTikTok').onclick=async()=>{try{await navigator.clipboard.writeText('@nqf');toast('تم نسخ الحساب');}catch{toast('@nqf');}};
  $('openTikTok').onclick=()=>window.open('https://www.tiktok.com/@nqf','_blank','noopener');
  ['musicLevel','sfxLevel','voiceLevel','sensitivity'].forEach(id=>$(id).addEventListener('input',e=>{const map={musicLevel:'music',sfxLevel:'sfx',voiceLevel:'voice',sensitivity:'sensitivity'};state.settings[map[id]]=Number(e.target.value);saveSettings();syncAudioSettings();}));
  $('quality').onchange=e=>{state.settings.quality=e.target.value;saveSettings();if(rendererReady)setQuality(e.target.value);};
  $('resetProgress').onclick=resetProgress;
  $('pause').onclick=pauseGame;$('interact').onclick=doInteract;
  $('flashToggle').onclick=()=>{
    if(!state.flashlight&&state.battery<=0){toast('نفدت بطارية الكشاف');sfx(95,.12,'sawtooth');return;}
    state.flashlight=!state.flashlight;$('flashToggle').classList.toggle('off',!state.flashlight);
    toast(state.flashlight?'الكشاف يعمل':'تم إطفاء الكشاف');sfx(state.flashlight?470:160,.1);
  };
  document.querySelectorAll('.wardrobe-tab').forEach(el=>el.addEventListener('click',()=>selectWardrobeTab(el.dataset.tab)));
  document.querySelectorAll('.wardrobe-item[data-slot]').forEach(el=>el.addEventListener('click',()=>{
    const slot=el.dataset.slot,value=el.dataset.value;
    if(state.loadout[slot]===value)return;
    state.loadout[slot]=value;saveLoadout();updateLoadoutUI();updateAvatarAppearance();
    const label=LOADOUT_NAMES[slot]?.[value]||'EQUIPPED';
    flashWardrobe('تم تجهيز '+(el.querySelector('b')?.textContent||label));
    loadoutSound();
  }));
  const avatarDrag=$('avatarDrag');
  avatarDrag.addEventListener('pointerdown',e=>{e.preventDefault();avatarPointer=e.pointerId;avatarLastX=e.clientX;avatarDrag.setPointerCapture(e.pointerId);avatarDrag.dataset.rotation=String(avatarRotation.toFixed(3));});
  avatarDrag.addEventListener('pointermove',e=>{if(e.pointerId!==avatarPointer)return;const dx=e.clientX-avatarLastX;avatarRotation+=dx*.012;avatarLastX=e.clientX;if(lobbyAvatar)lobbyAvatar.rotation.y=avatarRotation;avatarDrag.dataset.rotation=String(avatarRotation.toFixed(3));});
  function releaseAvatar(e){if(e.pointerId===avatarPointer)avatarPointer=null;}
  avatarDrag.addEventListener('pointerup',releaseAvatar);avatarDrag.addEventListener('pointercancel',releaseAvatar);
  document.addEventListener('pointerdown',()=>{initAudio();if(audioCtx?.state==='suspended')audioCtx.resume();},{once:true});
  updateLoadoutUI();

  // Mobile joystick and unrestricted right-side look drag.
  const joy=$('joystick'),knob=$('joyKnob'),lookArea=$('lookArea');
  joy.addEventListener('pointerdown',e=>{e.preventDefault();mobilePointer=e.pointerId;joy.setPointerCapture(e.pointerId);const r=joy.getBoundingClientRect();joyOrigin={x:r.left+r.width/2,y:r.top+r.height/2};updateJoy(e);});
  function updateJoy(e){const dx=e.clientX-joyOrigin.x,dy=e.clientY-joyOrigin.y,max=32,len=Math.hypot(dx,dy)||1,scale=Math.min(1,max/len);const x=dx*scale,y=dy*scale;knob.style.left=`calc(50% + ${x}px)`;knob.style.top=`calc(50% + ${y}px)`;state.move.x=x/max;state.move.z=y/max;}
  joy.addEventListener('pointermove',e=>{if(e.pointerId===mobilePointer)updateJoy(e);});
  function releaseJoy(e){if(e.pointerId!==mobilePointer)return;mobilePointer=null;state.move.x=0;state.move.z=0;knob.style.left='50%';knob.style.top='50%';}
  joy.addEventListener('pointerup',releaseJoy);joy.addEventListener('pointercancel',releaseJoy);
  lookArea.addEventListener('pointerdown',e=>{e.preventDefault();lookPointer=e.pointerId;lookArea.setPointerCapture(e.pointerId);lookLast={x:e.clientX,y:e.clientY};});
  lookArea.addEventListener('pointermove',e=>{if(e.pointerId!==lookPointer)return;const dx=e.clientX-lookLast.x,dy=e.clientY-lookLast.y;const sens=Number(state.settings.sensitivity)/100*.0032;state.yaw-=dx*sens;state.pitch=Math.max(-1.15,Math.min(1.15,state.pitch-dy*sens));lookLast={x:e.clientX,y:e.clientY};});
  function releaseLook(e){if(e.pointerId===lookPointer)lookPointer=null;}lookArea.addEventListener('pointerup',releaseLook);lookArea.addEventListener('pointercancel',releaseLook);
  $('view').addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&state.screen==='game'){lookPointer=e.pointerId;lookLast={x:e.clientX,y:e.clientY};$('view').setPointerCapture(e.pointerId);}});
  $('view').addEventListener('pointermove',e=>{if(e.pointerType!=='mouse'||lookPointer!==e.pointerId)return;state.yaw-=(e.clientX-lookLast.x)*.004;state.pitch=Math.max(-1.15,Math.min(1.15,state.pitch-(e.clientY-lookLast.y)*.004));lookLast={x:e.clientX,y:e.clientY};});
  $('view').addEventListener('pointerup',e=>{if(e.pointerId===lookPointer)lookPointer=null;});
  window.addEventListener('keydown',e=>{state.keys.add(e.key.toLowerCase());if(e.key.toLowerCase()==='e')doInteract();if(e.key==='Escape'&&state.screen==='game')pauseGame();});window.addEventListener('keyup',e=>state.keys.delete(e.key.toLowerCase()));
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&state.phase==='playing')pauseGame();});

  function renderLoop(now){requestAnimationFrame(renderLoop);if(!rendererReady)return;const dt=Math.min(.05,clock.getDelta());if(state.screen==='game'&&state.phase==='playing'){
      movePlayer(dt);updateCharacterAnimation(gameRig,dt,moving);if(state.flashlight){state.battery=Math.max(0,state.battery-dt*(100/Math.max(1,state.initialSeconds)));if(state.battery<=0){state.flashlight=false;$('flashToggle').classList.add('off');toast('نفدت بطارية الكشاف');}}
      if(now-state.lastSecond>=1000){state.seconds=Math.max(0,state.seconds-(now-state.lastSecond)/1000);state.lastSecond=now;const second=Math.ceil(state.seconds);if(state.seconds<=15&&state.seconds>0&&second!==tensionBeatSecond){tensionBeatSecond=second;sfx(52,.16,'sine',.18);setTimeout(()=>sfx(42,.13,'sine',.15),155);}if(state.seconds<=0)loseStage();updateHUD();}
    }
    updateCharacterAnimation(lobbyRig,dt,false);
    if(camera){
      if(state.screen==='game'){updateCamera(now/1000);lookAtTarget();}
      else{
        const mobileShowroom=window.matchMedia('(max-width: 720px)').matches;
        camera.position.set(.65+Math.sin(now*.00022)*.012,mobileShowroom?1.42:1.70,mobileShowroom?3.95:4.25);
        camera.lookAt(.65,mobileShowroom?.82:1.18,.55);
        if(prepKeyLight)prepKeyLight.intensity=state.screen==='lobby'?48:0;
        if(prepRimLight)prepRimLight.intensity=state.screen==='lobby'?7.5:0;
        viewModel.visible=false;flashlight.intensity=0;if(flashlightFill)flashlightFill.intensity=0;
        if(playerTorchSpot)playerTorchSpot.intensity=0;
        if(lobbyRig?.parts?.flashlightSpot)lobbyRig.parts.flashlightSpot.intensity=state.screen==='lobby'?18:0;
        if(gameRig?.parts?.flashlightSpot)gameRig.parts.flashlightSpot.intensity=0;
        if(lobbyAvatar){lobbyAvatar.visible=state.screen==='lobby';if(lobbyAvatar.visible){lobbyAvatar.rotation.y=avatarRotation;const idle=Math.sin(now*.0021)*.018;if(lobbyRig?.parts?.torso)lobbyRig.parts.torso.position.y=1.34+idle;if(lobbyRig?.parts?.head)lobbyRig.parts.head.position.y=2.03+idle;if(lobbyRig?.externalSpot)lobbyRig.externalSpot.intensity=18;}}
        if(gameAvatar)gameAvatar.visible=false;
      }
      for(const l of redLights){const pulse=Math.max(0,Math.sin(now*.0034+l.phase));l.light.intensity=.55+4.9*Math.pow(pulse,2.6);}
      updateDust(dt,now/1000);
    }
    if(scene&&renderer){try{if(composer)composer.render();else renderer.render(scene,camera);}catch(err){console.error('Render error',err);}}
  }

  async function boot(){
    const fill=$('loadFill'),pct=$('loadPercent');let progress=0;const timer=setInterval(()=>{progress=Math.min(82,progress+Math.random()*8+3);fill.style.width=progress+'%';pct.textContent=Math.floor(progress)+'%';},100);
    try{
      // Three.js is imported by the module loader before this file executes.
      const ok=initThree();
      if(!ok)throw new Error('WebGL renderer could not be initialized');
      createRoom(0);buildLobbyAvatar();updateLoadoutUI();requestAnimationFrame(renderLoop);
      await new Promise(r=>setTimeout(r,350));clearInterval(timer);fill.style.width='100%';pct.textContent='100%';
      if(localStorage.getItem('saw_intro_seen_v2')==='1')showScreen('lobby');else showScreen('intro');
    }catch(error){
      clearInterval(timer);fill.style.width='100%';pct.textContent='100%';
      $('loadError').textContent='تعذّر تشغيل الرسوميات ثلاثية الأبعاد. حدّث المتصفح أو جرّب فتح اللعبة في Safari مباشرة.';
      console.error('Game boot failed:',error);
      const retry=document.createElement('button');retry.className='btn primary';retry.textContent='إعادة المحاولة';retry.onclick=()=>location.reload();$('loader').querySelector('.stack').appendChild(retry);
    }
  }
  boot();
})();