let THREE;

(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const state = {
    screen: 'loader', phase: 'lobby', stage: 1, unlocked: 1, seconds: 90, initialSeconds: 90,
    lastFrame: 0, lastSecond: 0, yaw: 0, pitch: 0, move: {x:0,z:0}, keys: new Set(),
    battery: 100, flashlight: true, paused: false, target: null, toastTimer: 0,
    stageData: {}, codeOne: '', codeThree: '', countdownTimer: null, countdownInterval: null,
    settings: {music:25,sfx:75,voice:80,sensitivity:65,quality:'medium'},
    progress: {unlocked:1,completed:[],codeOne:'',codeThree:''}
  };
  const STAGES = {
    1:{name:'الزنزانة المغلقة',time:90,brief:'أنت مقيد في زنزانة. اعثر على المفتاح فوق الطاولة، ثم استخدم الرمز 417 لفتح لوحة الباب والهروب.',objective:'اعثر على المفتاح، ثم أدخل الرمز 417 وافتح باب الزنزانة.',intro:'افحص الزنزانة بهدوء. المفتاح قريب، لكن الرمز مخبأ في العلامات على الجدار.'},
    2:{name:'غرفة التروس',time:120,brief:'الرهينة داخل القفص. أوقف الآلة بسحب الرافعات حسب الترتيب 2 ثم 1 ثم 3، ثم افتح القفص.',objective:'اسحب الرافعات بالترتيب 2 ← 1 ← 3 ثم افتح القفص.',intro:'اسمع صوت التروس. لا تسحب الرافعات عشوائياً؛ الترتيب الصحيح 2 ثم 1 ثم 3.'},
    3:{name:'ممر الفخاخ',time:150,brief:'اجمع ثلاث بطاريات موزعة في الممر، ثم شغّل لوحة الكهرباء وافتح البوابة لإنقاذ الرهينة.',objective:'اجمع 3 بطاريات ثم شغّل لوحة الكهرباء وافتح البوابة.',intro:'الكشاف هو عينك في الظلام. راقب البطارية واجمع مصادر الطاقة الثلاثة.'},
    4:{name:'الغرفة الرئيسية',time:180,brief:'الاختبار الأخير. أدخل الشيفرة المجمعة من الاختبارات السابقة 417583 في لوحة الباب ثم اهرب.',objective:'أدخل الرمز المجمع 417583 في لوحة الخروج.',intro:'كل ما تعلمته يقود إلى هذه اللحظة. استخدم شيفرة المرحلتين السابقتين.'}
  };
  const progressKey = 'saw_with_hamood_progress_v2';
  const settingsKey = 'saw_with_hamood_settings_v2';
  try { Object.assign(state.progress, JSON.parse(localStorage.getItem(progressKey) || '{}')); } catch {}
  try { Object.assign(state.settings, JSON.parse(localStorage.getItem(settingsKey) || '{}')); } catch {}
  state.unlocked = Math.max(1,Math.min(4,Number(state.progress.unlocked)||1));

  let renderer, scene, camera, clock, raycaster, flashlight, flashlightTarget, viewModel, ambient, redLights=[], composer=null, bloomPass=null, postMode="off";
  let colliders=[], interactables=[], stageObjects=[], worldGroup=null, player={x:0,z:3.6}, rendererReady=false;
  let audioCtx=null, masterGain=null, musicGain=null, sfxGain=null, oscillator=null, voiceActive=false;
  let mobilePointer=null, lookPointer=null, joyOrigin={x:0,y:0}, lookLast={x:0,y:0}, moving=false;
  const tmpV = new THREE.Vector3();

  function showScreen(name){
    document.querySelectorAll('.screen').forEach(s=>s.classList.remove('active'));
    $('gameUI').classList.toggle('active',name==='game');
    if(name!=='game'){$(name)?.classList.add('active');}
    state.screen=name;
  }
  function saveProgress(){ try{localStorage.setItem(progressKey,JSON.stringify(state.progress));}catch{} }
  function saveSettings(){ try{localStorage.setItem(settingsKey,JSON.stringify(state.settings));}catch{} }
  function toast(message){ const el=$('toast');el.textContent=message;el.classList.add('show');clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>el.classList.remove('show'),1800); }
  function setObjective(text){$('objective').textContent='الهدف: '+text;}
  function updateSettingsUI(){
    $('musicLevel').value=state.settings.music;$('sfxLevel').value=state.settings.sfx;$('voiceLevel').value=state.settings.voice;
    $('sensitivity').value=state.settings.sensitivity;$('quality').value=state.settings.quality;
  }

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
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;const c=canvas.getContext('2d');
    if(channel==='normal'){
      c.fillStyle='#8080ff';c.fillRect(0,0,512,512);for(let i=0;i<6500;i++){const n=(Math.random()*28-14)|0;const r=Math.max(0,128+n),g=Math.max(0,128+n);c.fillStyle=`rgb(${r},${g},255)`;c.fillRect(Math.random()*512,Math.random()*512,2+Math.random()*4,2+Math.random()*4);}
    }else if(channel==='roughness'){
      const base=kind==='metal'?150:215;c.fillStyle=`rgb(${base},${base},${base})`;c.fillRect(0,0,512,512);for(let i=0;i<5000;i++){const v=Math.max(0,Math.min(255,base+(Math.random()-.5)*70));c.fillStyle=`rgb(${v|0},${v|0},${v|0})`;c.fillRect(Math.random()*512,Math.random()*512,2+Math.random()*5,2+Math.random()*5);}
    }else if(kind==='concrete'){

      c.fillStyle='#6f6b65';c.fillRect(0,0,512,512);
      for(let i=0;i<9500;i++){const v=Math.random()*75;c.fillStyle=`rgba(${v},${v},${v},${Math.random()*.22})`;const x=Math.random()*512,y=Math.random()*512;c.fillRect(x,y,Math.random()*4+1,Math.random()*4+1);}
      for(let i=0;i<16;i++){c.strokeStyle='rgba(25,22,20,.18)';c.lineWidth=1+Math.random()*2;c.beginPath();let x=Math.random()*512,y=Math.random()*512;c.moveTo(x,y);for(let j=0;j<5;j++){x+=(Math.random()-.5)*60;y+=Math.random()*50;c.lineTo(x,y);}c.stroke();}
    } else if(kind==='rust'){
      c.fillStyle='#3d302a';c.fillRect(0,0,512,512);for(let i=0;i<5500;i++){const r=30+Math.random()*150;c.fillStyle=`rgba(${r|0},${(r*.42)|0},${(r*.2)|0},${Math.random()*.35})`;c.beginPath();c.arc(Math.random()*512,Math.random()*512,Math.random()*9,0,Math.PI*2);c.fill();}
    } else {c.fillStyle='#393a38';c.fillRect(0,0,512,512);for(let i=0;i<1800;i++){c.fillStyle=`rgba(220,220,210,${Math.random()*.08})`;c.fillRect(Math.random()*512,Math.random()*512,Math.random()*3,Math.random()*3);}}
    const texture=new THREE.CanvasTexture(canvas);texture.wrapS=texture.wrapT=THREE.RepeatWrapping;texture.repeat.set(2,2);texture.colorSpace=channel==='color'?THREE.SRGBColorSpace:THREE.NoColorSpace;return texture;
  }
  const mats={};
  function material(name,color,roughness=.9,metalness=0,texture=null){
    const key=name+color;if(mats[key])return mats[key];mats[key]=new THREE.MeshStandardMaterial({color,roughness,metalness,map:texture||null});return mats[key];
  }
  const concreteTex=canvasTexture('concrete'),rustTex=canvasTexture('rust'),metalTex=canvasTexture('metal');
  const concreteNormal=canvasTexture('concrete','normal'),concreteRough=canvasTexture('concrete','roughness'),metalNormal=canvasTexture('metal','normal'),metalRough=canvasTexture('metal','roughness');
  function pbr(name,color,roughness,metalness,map,normalMap,roughnessMap){const m=new THREE.MeshStandardMaterial({color,roughness,metalness,map,normalMap,roughnessMap});return m;}
  const MAT={wall:pbr('wall','#8c8981',.98,0,concreteTex,concreteNormal,concreteRough),floor:pbr('floor','#484542',.97,0,concreteTex,concreteNormal,concreteRough),metal:pbr('metal','#62615b',.65,.78,metalTex,metalNormal,metalRough),rust:pbr('rust','#6d3022',.8,.32,rustTex,metalNormal,concreteRough),dark:material('dark','#111416',.9,.2),red:material('red','#73131a',.55,.25),yellow:material('yellow','#c9a52b',.65,.1),skin:material('skin','#76645a',.9),cloth:material('cloth','#202124',.95),glass:new THREE.MeshPhysicalMaterial({color:0x789099,metalness:.1,roughness:.12,transparent:true,opacity:.28,side:THREE.DoubleSide}),white:material('white','#c5bda9',.9)};
  function box(parent,x,y,z,w,h,d,mat,opts={}){const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);mesh.position.set(x,y,z);mesh.castShadow=false;mesh.receiveShadow=false;if(opts.name)mesh.name=opts.name;if(opts.userData)Object.assign(mesh.userData,opts.userData);parent.add(mesh);return mesh;}
  function cylinder(parent,x,y,z,r1,r2,h,mat,segments=16,rotation=null){const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,segments),mat);mesh.position.set(x,y,z);if(rotation)mesh.rotation.set(...rotation);parent.add(mesh);return mesh;}
  function sphere(parent,x,y,z,r,mat){const mesh=new THREE.Mesh(new THREE.SphereGeometry(r,12,9),mat);mesh.position.set(x,y,z);parent.add(mesh);return mesh;}
  function addCollider(x,z,w,d){colliders.push({x,z,w,d});}
  function addInteractable(mesh,label,action,radius=3.5){mesh.userData.interactLabel=label;mesh.userData.action=action;mesh.userData.range=radius;interactables.push(mesh);return mesh;}
  function clearWorld(){if(!worldGroup)return;worldGroup.traverse(o=>{if(o.geometry)o.geometry.dispose();});scene.remove(worldGroup);worldGroup=null;colliders=[];interactables=[];stageObjects=[];redLights=[];}
  function makeLamp(parent,x,y,z){cylinder(parent,x,y,z,.035,.035,.4,MAT.metal,8);const bulb=sphere(parent,x,y-.25,z,.12,material('bulb'+x,'#ff4b3e',.25,.1));const light=new THREE.PointLight(0xff2929,2.2,7,2);light.position.set(x,y-.35,z);parent.add(light);redLights.push({light,phase:Math.random()*5});}
  function makeDoor(parent,label,action){
    const group=new THREE.Group();group.position.set(0,0,-4.82);parent.add(group);
    box(group,0,1.45,0,2.2,2.9,.18,MAT.dark);box(group,0,1.45,.12,1.82,2.55,.07,MAT.rust);
    for(let i=-4;i<=4;i++){box(group,i*.19,1.45,.18,.055,2.55,.08,MAT.metal);}
    for(let y=.25;y<2.75;y+=.48)box(group,0,y,.18,1.83,.045,.085,MAT.metal);
    box(group,.62,1.4,.27,.23,.38,.08,MAT.yellow);
    const sign=box(group,.62,2.3,.24,.42,.4,.06,MAT.yellow);sign.name='warning sign';
    return addInteractable(group,label,action,4.2);
  }
  function createRoom(stage){
    clearWorld();worldGroup=new THREE.Group();scene.add(worldGroup);
    // Ground, rough concrete shell and reinforced ceiling.
    const floor=new THREE.Mesh(new THREE.PlaneGeometry(12,11),MAT.floor);floor.rotation.x=-Math.PI/2;floor.position.set(0,0,0);worldGroup.add(floor);
    box(worldGroup,0,2.2,-5.55,12,.38,.45,MAT.wall);box(worldGroup,-6,2.2,0,.42,4.8,11,MAT.wall);box(worldGroup,6,2.2,0,.42,4.8,11,MAT.wall);box(worldGroup,0,4.55,0,12,.35,11,MAT.dark);
    // Wall seams / floor drain details.
    for(let x=-5;x<=5;x+=1.25){box(worldGroup,x,2.2,-5.31,.025,4.0,.012,MAT.dark);}
    for(let z=-4.8;z<=4.8;z+=1.2){box(worldGroup,-5.72,.02,z,.015,.025,.8,MAT.metal);}
    makeLamp(worldGroup,-3.8,3.9,-2.8);makeLamp(worldGroup,3.7,3.9,1.2);
    // Ceiling pipes.
    for(let x of [-4.7,-4.35])cylinder(worldGroup,x,4.04,0,.075,.075,9,MAT.rust,10,[Math.PI/2,0,0]);
    // Warning graphics as physical sign strips.
    for(let i=0;i<4;i++){const stain=box(worldGroup,-5.75,2.25,-3.5+i*.5,.018,.14,.13,MAT.red);stain.rotation.z=(i%2?-.35:.25);}
    // Stage-specific props and interaction objects.
    if(stage===0){
      const torso=box(worldGroup,2.7,1.15,-3.8,.5,1.4,.35,MAT.cloth);sphere(worldGroup,2.7,2,-3.8,.3,MAT.dark);const mask=sphere(worldGroup,2.7,2,-3.5,.2,MAT.white);mask.scale.set(1,.8,.35);
      const title=box(worldGroup,-1.7,2.5,-5.28,3.4,.45,.025,MAT.red);title.rotation.z=-.04;
    }
    if(stage===1){
      // Cell bars and cot.
      for(let x=-2.2;x<=-.8;x+=.23)cylinder(worldGroup,x,1.35,-3.95,.035,.035,2.7,MAT.metal,8);
      box(worldGroup,-1.5,2.72,-3.95,1.65,.08,.13,MAT.metal);
      box(worldGroup,-3.15,.5,-1.45,1.9,.32,2.1,MAT.dark);box(worldGroup,-3.15,.72,-1.45,1.8,.12,2,MAT.rust);addCollider(-3.15,-1.45,1.7,1.8);
      const key=sphere(worldGroup,-2.9,.98,-1.4,.12,MAT.yellow);key.scale.set(1.4,.35,.4);addInteractable(key,'التقط المفتاح',()=>{if(state.stageData.hasKey){toast('المفتاح معك بالفعل');return;}state.stageData.hasKey=true;key.visible=false;sfx(620,.15,'triangle');toast('حصلت على مفتاح الزنزانة');setObjective('أدخل الرمز 417 في لوحة الباب.');});
      const keypad=box(worldGroup,1.2,1.55,-5.23,.48,.65,.12,MAT.dark);addInteractable(keypad,'لوحة الأرقام',()=>openCodeModal('417','أدخل رمز الزنزانة',()=>{state.stageData.codeOK=true;state.progress.codeOne='417';saveProgress();toast('تم قبول الرمز');setObjective('استخدم المفتاح وافتح باب الزنزانة.');sfx(740,.2,'sine');}));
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
      renderer=new THREE.WebGLRenderer({canvas,antialias:state.settings.quality!=='low',alpha:false,powerPreference:'low-power',precision:'mediump'});
      renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
      rendererReady=true;scene=new THREE.Scene();scene.background=new THREE.Color(0x050607);scene.fog=new THREE.FogExp2(0x080a0c,.085);
      camera=new THREE.PerspectiveCamera(72,innerWidth/innerHeight,.06,45);camera.position.set(0,1.65,3.6);scene.add(camera);
      ambient=new THREE.HemisphereLight(0x78808a,0x17110e,.38);scene.add(ambient);
      const redFill=new THREE.PointLight(0x9d101b,1.5,14,2);redFill.position.set(0,3.8,-2.5);scene.add(redFill);
      flashlight=new THREE.SpotLight(0xffe9c7,8,18,Math.PI/7,.5,1.3);flashlight.position.set(0,0,0);flashlightTarget=new THREE.Object3D();flashlightTarget.position.set(0,0,-1);camera.add(flashlight);camera.add(flashlightTarget);flashlight.target=flashlightTarget;
      // Flashlight body and stylized hand viewmodel, parented to the camera.
      viewModel=new THREE.Group();viewModel.position.set(-.47,-.42,-.83);viewModel.rotation.set(.08,-.16,-.1);camera.add(viewModel);
      const handMat=material('hand','#927763',.9);const sleeve=box(viewModel,.04,-.02,-.04,.28,.19,.36,MAT.cloth);sleeve.rotation.z=-.18;
      const hand=sphere(viewModel,-.02,.02,-.17,.105,handMat);hand.scale.set(1.3,.68,1.1);
      const torch=cylinder(viewModel,-.06,.04,-.44,.07,.09,.42,MAT.metal,16,[Math.PI/2,0,0]);
      const lens=cylinder(viewModel,-.06,.04,-.66,.09,.08,.055,MAT.yellow,16,[Math.PI/2,0,0]);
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
    state.settings.quality=level;const ratio=level==='low'?.75:level==='high'?1.5:1;renderer?.setPixelRatio(ratio);
    if(scene)scene.fog.density=level==='low'?.055:level==='high'?.09:.075;
    if(renderer){renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=level==='high'?1.12:1.04;}
    if(level==='high'){if(postMode==='off')enableBloom();}else if(composer){composer.dispose();composer=null;bloomPass=null;postMode='off';}
  }

  function intersects(x,z,boxData,radius=.28){return x>boxData.x-boxData.w/2-radius&&x<boxData.x+boxData.w/2+radius&&z>boxData.z-boxData.d/2-radius&&z<boxData.z+boxData.d/2+radius;}
  function canMove(x,z){if(x<-5.55||x>5.55||z<-5.12||z>5.12)return false;for(const b of colliders){if(intersects(x,z,b))return false;}return true;}
  function movePlayer(dt){
    const k=state.keys;let ix=state.move.x,iz=state.move.z;
    if(k.has('w')||k.has('arrowup'))iz-=1;if(k.has('s')||k.has('arrowdown'))iz+=1;if(k.has('a'))ix-=1;if(k.has('d'))ix+=1;
    const len=Math.hypot(ix,iz);if(len>1){ix/=len;iz/=len;}if(!len){moving=false;return;}moving=true;
    const speed=(k.has('shift')?3.2:2.25)*dt;const sin=Math.sin(state.yaw),cos=Math.cos(state.yaw);
    const dx=(ix*cos+iz*sin)*speed,dz=(iz*cos-ix*sin)*speed;
    if(canMove(player.x+dx,player.z))player.x+=dx;
    if(canMove(player.x,player.z+dz))player.z+=dz;
  }
  function updateCamera(t){camera.position.set(player.x,1.63+(moving?Math.sin(t*11)*.035:Math.sin(t*1.2)*.008),player.z);camera.rotation.order='YXZ';camera.rotation.y=state.yaw;camera.rotation.x=state.pitch;viewModel.position.y=-.42+(moving?Math.sin(t*11)*.012:0);viewModel.rotation.z=-.1+(moving?Math.sin(t*11)*.02:0);viewModel.visible=state.flashlight;flashlight.intensity=state.flashlight?8:0;}
  function lookAtTarget(){
    if(state.screen!=='game'||state.phase!=='playing')return;
    raycaster.setFromCamera(new THREE.Vector2(0,0),camera);const hits=raycaster.intersectObjects(interactables,true);let found=null;
    for(const hit of hits){let o=hit.object;while(o&& !o.userData.action)o=o.parent;if(o&&hit.distance<=(o.userData.range||3.5)){found=o;break;}}
    state.target=found;$('interact').classList.toggle('show',!!found);$('interact').textContent=found?found.userData.interactLabel:'تفاعل';
  }
  function doInteract(){if(!state.target){toast('وجّه النظر نحو شيء يمكنك التفاعل معه');return;}const action=state.target.userData.action;action();sfx(250,.07,'square',.12);}

  function stageBrief(stage){
    document.querySelectorAll('.screen').forEach(el=>el.classList.remove('active'));
    state.screen='game';
    state.stage=stage;state.seconds=STAGES[stage].time;state.initialSeconds=state.seconds;state.stageData={hasKey:false,codeOK:false,levers:[],leversDone:false,fuses:[false,false,false],power:false,finalOK:false};
    player={x:0,z:3.6};state.yaw=0;state.pitch=0;state.battery=100;state.flashlight=true;state.phase='brief';
    createRoom(stage);$('stageName').textContent=`${stage} — ${STAGES[stage].name}`;setObjective(STAGES[stage].objective);$('batteryText').textContent='100%';$('batteryFill').style.width='100%';$('flashToggle').classList.remove('off');
    $('modalRoot').classList.add('active');$('modalRoot').innerHTML=`<div class="panel"><div class="eyebrow">STAGE ${stage} BRIEFING</div><h2>${STAGES[stage].name}</h2><p>${STAGES[stage].brief}</p><p class="hint">سيبدأ المؤقت بعد التسجيل والعد التنازلي.</p><div class="modal-actions"><button id="briefStart" class="btn primary">استمع وابدأ الاختبار</button><button id="briefBack" class="btn secondary">العودة للقائمة</button></div></div>`;
    $('gameUI').classList.add('active');
    $('briefStart').onclick=async()=>{initAudio();$('briefStart').disabled=true;$('briefStart').textContent='جارٍ تشغيل التسجيل…';await speak(STAGES[stage].intro);$('modalRoot').classList.remove('active');startCountdown();};
    $('briefBack').onclick=()=>{cancelTimers();$('modalRoot').classList.remove('active');$('gameUI').classList.remove('active');showScreen('stageSelect');};
    state.progress.codeOne=state.progress.codeOne||'';state.progress.codeThree=state.progress.codeThree||'';
  }
  function startCountdown(){cancelTimers();state.phase='countdown';let count=3;toast(`يبدأ الاختبار بعد ${count}`);state.countdownInterval=setInterval(()=>{count--;if(count>0){toast(`يبدأ الاختبار بعد ${count}`);sfx(260,.08);}else{clearInterval(state.countdownInterval);state.countdownInterval=null;state.phase='playing';state.lastSecond=performance.now();sfx(540,.2,'triangle');}},1000);}
  function cancelTimers(){if(state.countdownTimer){clearTimeout(state.countdownTimer);state.countdownTimer=null;}if(state.countdownInterval){clearInterval(state.countdownInterval);state.countdownInterval=null;}if(window.speechSynthesis)window.speechSynthesis.cancel();if(voiceActive){voiceActive=false;if(musicGain&&audioCtx)musicGain.gain.setTargetAtTime(state.settings.music/100*.22,audioCtx.currentTime,.1);}}
  function pauseGame(){if(state.phase!=='playing'&&state.phase!=='countdown')return;state.paused=true;state.phase='paused';cancelTimers();$('modalRoot').classList.add('active');$('modalRoot').innerHTML='<div class="panel"><h2>إيقاف مؤقت</h2><p>توقف الوقت أثناء الإيقاف.</p><div class="modal-actions"><button id="resumeGame" class="btn primary">متابعة</button><button id="backMenu" class="btn secondary">القائمة الرئيسية</button></div></div>';$('resumeGame').onclick=()=>{$('modalRoot').classList.remove('active');state.paused=false;state.phase='playing';state.lastSecond=performance.now();};$('backMenu').onclick=()=>{cancelTimers();state.paused=false;$('modalRoot').classList.remove('active');$('gameUI').classList.remove('active');showScreen('lobby');};}
  function openCodeModal(correct,title,onCorrect){
    const root=$('modalRoot');root.classList.add('active');root.innerHTML=`<div class="panel"><h2>${title}</h2><p>أدخل الأرقام ثم اضغط تأكيد.</p><input id="puzzleCode" class="code-input" inputmode="numeric" autocomplete="off" maxlength="6" aria-label="رمز القفل"><div class="modal-actions"><button id="submitCode" class="btn primary">تأكيد الرمز</button><button id="cancelCode" class="btn secondary">إلغاء</button></div><p id="codeError" class="hint"></p></div>`;
    $('submitCode').onclick=()=>{if($('puzzleCode').value.trim()===correct){root.classList.remove('active');onCorrect();}else{$('codeError').textContent='الرمز غير صحيح. حاول مرة أخرى.';sfx(110,.16,'sawtooth');}};
    $('cancelCode').onclick=()=>root.classList.remove('active');
  }
  function pullLever(number,handle){
    if(state.stageData.leversDone){toast('الآلة متوقفة بالفعل');return;}
    const expected=[2,1,3][state.stageData.levers.length];
    if(number!==expected){state.stageData.levers=[];toast('ترتيب خاطئ! تمت إعادة ضبط الرافعات.');sfx(90,.25,'sawtooth');return;}
    state.stageData.levers.push(number);handle.rotation.z=-.75;sfx(190,.2,'square');toast(`رافعة ${number} صحيحة (${state.stageData.levers.length}/3)`);
    if(state.stageData.levers.length===3){state.stageData.leversDone=true;setObjective('القفص توقف. افتح القفص ثم اخرج.');toast('توقفت الآلة وارتفع القفص!');}
  }
  function winStage(){
    cancelTimers();state.phase='won';state.progress.completed=Array.from(new Set([...(state.progress.completed||[]),state.stage]));state.progress.unlocked=Math.max(state.progress.unlocked||1,Math.min(4,state.stage+1));state.unlocked=state.progress.unlocked;
    if(state.stage===1)state.progress.codeOne='417';if(state.stage===3)state.progress.codeThree='583';saveProgress();sfx(660,.32,'triangle');
    const next=state.stage<4?`<button id="nextStage" class="btn primary">المرحلة التالية</button>`:'<button id="returnLobby" class="btn primary">العودة إلى اللوبي</button>';
    $('modalRoot').classList.add('active');$('modalRoot').innerHTML=`<div class="panel" style="text-align:center"><div class="eyebrow">TEST CLEARED</div><h2 style="color:#d6b98f;font-size:32px">نجحت في الاختبار</h2><p>الوقت المتبقي: ${formatTime(state.seconds)}</p><p>تم حفظ تقدمك وفتح المرحلة التالية.</p><div class="modal-actions">${next}<button id="retryStage" class="btn secondary">إعادة المرحلة</button></div></div>`;
    $('nextStage')?.addEventListener('click',()=>{$('modalRoot').classList.remove('active');stageBrief(state.stage+1);});$('returnLobby')?.addEventListener('click',()=>{$('modalRoot').classList.remove('active');$('gameUI').classList.remove('active');showScreen('lobby');});$('retryStage').onclick=()=>{$('modalRoot').classList.remove('active');stageBrief(state.stage);};
  }
  function loseStage(){cancelTimers();state.phase='lost';sfx(65,.75,'sawtooth');$('modalRoot').classList.add('active');$('modalRoot').innerHTML=`<div class="panel" style="text-align:center"><div class="eyebrow">TIME EXPIRED</div><h2 style="font:54px Impact;color:#c42c32;letter-spacing:4px">GAME OVER</h2><p>انتهى الوقت قبل إكمال الاختبار.</p><div class="modal-actions"><button id="retryStage" class="btn primary">إعادة المرحلة</button><button id="loseLobby" class="btn secondary">العودة إلى اللوبي</button></div></div>`;$('retryStage').onclick=()=>{$('modalRoot').classList.remove('active');stageBrief(state.stage);};$('loseLobby').onclick=()=>{$('modalRoot').classList.remove('active');$('gameUI').classList.remove('active');showScreen('lobby');};}
  function updateHUD(){ $('timer').textContent=formatTime(state.seconds);$('timer').classList.toggle('urgent',state.seconds<=15);$('batteryText').textContent=`${Math.ceil(state.battery)}%`;$('batteryFill').style.width=`${state.battery}%`; }
  function formatTime(s){const n=Math.max(0,Math.ceil(s));return `${String(Math.floor(n/60)).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;}

  function fillStageCards(){const grid=$('stageGrid');grid.innerHTML='';for(let i=1;i<=4;i++){const card=document.createElement('button');const unlocked=i<=state.progress.unlocked;card.className='stage-card'+(unlocked?'':' locked');card.disabled=!unlocked;card.innerHTML=`<strong>${i}. ${STAGES[i].name}</strong><small>${STAGES[i].time} ثانية · ${unlocked?'متاحة':'مقفلة 🔒'}</small>`;card.onclick=()=>stageBrief(i);grid.appendChild(card);}}
  function resetProgress(){ $('modalRoot').classList.add('active');$('modalRoot').innerHTML='<div class="panel"><h2>إعادة ضبط التقدم؟</h2><p>سيتم إغلاق المراحل المفتوحة ومسح الشيفرات المحفوظة. هل أنت متأكد؟</p><div class="modal-actions"><button id="yesReset" class="btn danger">نعم، إعادة الضبط</button><button id="noReset" class="btn secondary">إلغاء</button></div></div>';$('yesReset').onclick=()=>{state.progress={unlocked:1,completed:[],codeOne:'',codeThree:''};state.unlocked=1;saveProgress();$('modalRoot').classList.remove('active');fillStageCards();toast('تمت إعادة ضبط التقدم');};$('noReset').onclick=()=>$('modalRoot').classList.remove('active');}

  // Screen navigation and settings.
  $('skipIntro').onclick=()=>{localStorage.setItem('saw_intro_seen_v2','1');showScreen('lobby');};
  $('enterLobby').onclick=()=>{localStorage.setItem('saw_intro_seen_v2','1');showScreen('lobby');};
  $('play').onclick=()=>{fillStageCards();showScreen('stageSelect');};$('stageBack').onclick=()=>showScreen('lobby');
  $('settings').onclick=()=>{updateSettingsUI();showScreen('settingsPanel');};$('settingsBack').onclick=()=>showScreen('lobby');
  $('credits').onclick=()=>showScreen('creditsPanel');$('creditsBack').onclick=()=>showScreen('lobby');
  $('copyTikTok').onclick=async()=>{try{await navigator.clipboard.writeText('@nqf');toast('تم نسخ الحساب');}catch{toast('@nqf');}};
  $('openTikTok').onclick=()=>window.open('https://www.tiktok.com/@nqf','_blank','noopener');
  ['musicLevel','sfxLevel','voiceLevel','sensitivity'].forEach(id=>$(id).addEventListener('input',e=>{const map={musicLevel:'music',sfxLevel:'sfx',voiceLevel:'voice',sensitivity:'sensitivity'};state.settings[map[id]]=Number(e.target.value);saveSettings();syncAudioSettings();}));
  $('quality').onchange=e=>{state.settings.quality=e.target.value;saveSettings();if(rendererReady)setQuality(e.target.value);};$('resetProgress').onclick=resetProgress;
  $('pause').onclick=pauseGame;$('interact').onclick=doInteract;
  $('flashToggle').onclick=()=>{state.flashlight=!state.flashlight;$('flashToggle').classList.toggle('off',!state.flashlight);toast(state.flashlight?'الكشاف يعمل':'تم إطفاء الكشاف');sfx(state.flashlight?470:160,.1);};
  document.addEventListener('pointerdown',()=>{initAudio();if(audioCtx?.state==='suspended')audioCtx.resume();},{once:true});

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
      movePlayer(dt);if(state.flashlight){state.battery=Math.max(0,state.battery-dt*.22);if(state.battery<=0){state.flashlight=false;$('flashToggle').classList.add('off');toast('نفدت بطارية الكشاف');}}
      if(now-state.lastSecond>=1000){state.seconds=Math.max(0,state.seconds-(now-state.lastSecond)/1000);state.lastSecond=now;if(state.seconds<=15&&state.seconds>0&&Math.floor(state.seconds)%2===0)sfx(95,.06,'sine',.06);if(state.seconds<=0)loseStage();updateHUD();}
    }
    if(camera){updateCamera(now/1000);lookAtTarget();for(const l of redLights)l.light.intensity=1.5+Math.sin(now*.003+l.phase)*.35;}
    if(state.screen==='game'&&scene&&renderer){try{if(composer)composer.render();else renderer.render(scene,camera);}catch(err){console.error('Render error',err);}}
  }

  async function boot(){
    const fill=$('loadFill'),pct=$('loadPercent');let progress=0;const timer=setInterval(()=>{progress=Math.min(82,progress+Math.random()*8+3);fill.style.width=progress+'%';pct.textContent=Math.floor(progress)+'%';},100);
    try{
      // Dynamic import means a CDN/network failure is caught and reported instead of leaving an endless loader.
      const loadWithTimeout=url=>Promise.race([import(url),new Promise((_,reject)=>setTimeout(()=>reject(new Error('module load timeout')),14000))]);
      try{THREE=await loadWithTimeout('https://cdn.jsdelivr.net/npm/three@0.164.1/build/three.module.js');}
      catch(firstError){THREE=await loadWithTimeout('https://unpkg.com/three@0.164.1/build/three.module.js');}
      const ok=initThree();
      if(!ok)throw new Error('WebGL renderer could not be initialized');
      createRoom(0);requestAnimationFrame(renderLoop);
      await new Promise(r=>setTimeout(r,350));clearInterval(timer);fill.style.width='100%';pct.textContent='100%';
      if(localStorage.getItem('saw_intro_seen_v2')==='1')showScreen('lobby');else showScreen('intro');
    }catch(error){
      clearInterval(timer);fill.style.width='100%';pct.textContent='100%';
      $('loadError').textContent='تعذّر تحميل محرك Three.js. تأكد من اتصال الإنترنت ثم أعد تحميل الصفحة. إذا تكرر الخطأ جرّب شبكة أخرى أو متصفحاً محدثاً.';
      console.error('Game boot failed:',error);
      const retry=document.createElement('button');retry.className='btn primary';retry.textContent='إعادة المحاولة';retry.onclick=()=>location.reload();$('loader').querySelector('.stack').appendChild(retry);
    }
  }
  boot();
})();