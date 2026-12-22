import * as THREE from 'three';

/* THE BLACK NIGHT — browser vertical-slice prototype.
   The browser client never trusts player movement or inventory as authoritative state.
   Multiplayer room state and item collection are validated by the WebSocket server. */
const $ = id => document.getElementById(id);
const storage = {
  get(k,d){try{return JSON.parse(localStorage.getItem(k)) ?? d}catch{return d}},
  set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
};
const CHAPTERS=[
 {name:'المدخل والممر الرئيسي',desc:'تستيقظ الفرقة على أرضية المدخل. البوابة أُغلقت خلفكم.',objective:'اجمع رموز التطهير الثلاثة ثم افحص الباب الرئيسي.',time:360},
 {name:'المطبخ والمخزن',desc:'أصوات أدوات تتحرك من تلقاء نفسها. لا تصدر ضجيجاً.',objective:'ابحث عن مواد الطقس في المطبخ والمخزن.',time:420},
 {name:'الصالة واللوحات الملعونة',desc:'الوجوه في اللوحات لا تبقى في مكانها. لا تدعها تراك.',objective:'اكتشف اللوحات الصحيحة وأوقف مراقبتها.',time:420},
 {name:'الدرج والطابق العلوي',desc:'مصابيح الطابق العلوي تتقطع. حافظ على طاقتك.',objective:'أعد تشغيل لوحة الكهرباء وافتح غرفة النوم.',time:480},
 {name:'القبو والمغسلة الصناعية',desc:'ضباب كثيف وأنابيب تصدر طرقات من الداخل.',objective:'اعثر على صمام التطهير في القبو.',time:480},
 {name:'الفناء الممطر والغرفة المحورية',desc:'العاصفة تشتد. حان وقت الطقس الأخير.',objective:'أكمل الطقس الأخير واطرد الكيان الرئيسي.',time:540}
];
const OPERATIVES=[
 {name:'ARLEN VALE',arabic:'آرلن · الحارس',role:'FIELD SPECIALIST',gender:'M',skin:0x59615f,coat:0x252b2b,hair:0x201b19,accent:0x9c3237},
 {name:'DR. MIRA HALE',arabic:'د. ميرا · الطبيبة',role:'MEDICAL SUPPORT',gender:'F',skin:0x967767,coat:0x4b5452,hair:0x252027,accent:0x9f3438},
 {name:'ELIAS CROSS',arabic:'إلياس · الفني',role:'SYSTEMS EXPERT',gender:'M',skin:0x987d67,coat:0x50545b,hair:0x332720,accent:0xb0854e},
 {name:'NORA REED',arabic:'نورا · المتعقبة',role:'FIELD SCOUT',gender:'F',skin:0x9b806d,coat:0x414b43,hair:0x3c2821,accent:0x637d5d}
];
const DIFFICULTIES={
 easy:{label:'سهل',entity:.72,loot:1.35,sanity:.72,note:'كيان أبطأ · موارد أكثر · ضغط أقل'},
 medium:{label:'متوسط',entity:1,loot:1,sanity:1,note:'سرعة وموارد وضغط متوازن'},
 hard:{label:'صعب',entity:1.38,loot:.68,sanity:1.42,note:'كيان أسرع · موارد أقل · ضغط أعلى'}
};
let profile=storage.get('tbn_profile_v1',{name:'Investigator',xp:0,character:0,badges:[],items:0});
let selectedStage=1,difficulty='medium',selectedCharacter=Number(profile.character)||0,ready=false;
let ws=null,serverUrl=storage.get('tbn_server_url',''),room=null,selfId=null,isHost=false,localMode=false,players=[];
let audioCtx=null,masterGain=null,ambientOsc=[],voiceEnabled=false,localStream=null;
let peers=new Map(),audioEls=new Map(),netTimer=0,lastMoveSend=0;
let gameActive=false,spectating=false,gameClock=0,sanity=100,stamina=100,flashlightOn=true,selectedTool='flashlight',ammo=4,objectiveItems=0,doorOpened=false,ghostActive=false;
let renderer,scene,camera,clock,worldGroup,previewRoot,playerRoot,flashlightMesh,flashSpot,ghostRoot,enemyRoot,doorRoot;
let lights=[],dust=[],walkPhase=0,lastStep=0,lastKnock=0,lastScare=0,lastFrame=0,fxShake=0,rainGroup=null,ghostNetTarget=null,ghostSendAt=0,worldColliders=[];
let yaw=0,pitch=0,keys=new Set(),move={x:0,z:0},joyPointer=null,lookPointer=null,lastPointer=null,joystickAxis={x:0,y:0};
let pointerLocked=false,interactable=null,viewWeapon=null,remoteRoots=new Map(),worldCollectibles=[],localCollected=new Set();
const isMobile=()=>!!(navigator.userAgentData?.mobile||/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)||('ontouchstart'in window&&navigator.maxTouchPoints>1));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function levelFor(xp){return 1+Math.floor(Math.max(0,xp)/250)}
function updateProfile(){
 const xp=profile.xp||0,level=levelFor(xp),inside=xp%250;
 $('myLevel').textContent=String(level).padStart(2,'0');$('myXP').textContent=inside+' / 250 XP';$('xpFill').style.width=(inside/250*100)+'%';
 $('rankName').textContent='الرتبة: '+(level<5?'مبتدئ':level<12?'محقق ميداني':level<25?'خبير تطهير':'حارس الليلة السوداء')+' · محفوظ محلياً';
 $('myNameDisplay').textContent=(profile.name||'Investigator').toUpperCase();$('myAvatar').textContent=(profile.name||'M').slice(0,1).toUpperCase();
 $('myPlatform').textContent=isMobile()?'MOBILE · جوال':'DESKTOP · PC';
}
function saveProfile(){storage.set('tbn_profile_v1',profile);updateProfile();send({type:'profile',profile:publicProfile()})}
function publicProfile(){return {name:String(profile.name||'Investigator').slice(0,18),level:levelFor(profile.xp||0),xp:profile.xp||0,character:selectedCharacter,platform:isMobile()?'mobile':'pc'}}
function addXP(amount,label){profile.xp=(profile.xp||0)+amount;saveProfile();toast('+'+amount+' XP · '+label)}
function toast(message){const el=$('toast');if(!el)return;el.textContent=message;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),2300)}
function showScreen(id){document.querySelectorAll('.screen').forEach(x=>x.classList.remove('active'));if(id)$(id).classList.add('active')}
function dialog(id,on=true){$(id).classList.toggle('active',on)}
function send(message){if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify(message))}
function setNetStatus(text,online=false){$('networkStatus').textContent=text;$('networkStatus').style.color=online?'#9bc79a':'#c7a98a'}
function connectServer(){
 if(!serverUrl){dialog('networkDialog');return}
 if(!/^wss?:\/\//i.test(serverUrl)){toast('عنوان الخادم يجب أن يبدأ بـ ws:// أو wss://');return}
 try{ws?.close();ws=new WebSocket(serverUrl)}catch(e){toast('تعذر إنشاء الاتصال: '+e.message);return}
 setNetStatus('CONNECTING…');
 ws.addEventListener('open',()=>{setNetStatus('SERVER CONNECTED',true);send({type:'hello',profile:publicProfile()});if(new URLSearchParams(location.search).has('room'))send({type:'joinRoom',code:new URLSearchParams(location.search).get('room'),profile:publicProfile()})});
 ws.addEventListener('message',e=>{let m;try{m=JSON.parse(e.data)}catch{return}handleServerMessage(m)});
 ws.addEventListener('close',()=>{setNetStatus('SERVER OFFLINE · SOLO AVAILABLE');if(!localMode){room=null;selfId=null;renderParty();}});
 ws.addEventListener('error',()=>{setNetStatus('CONNECTION ERROR');toast('تعذر الوصول إلى الخادم. راجع عنوان الخادم.')});
}
function handleServerMessage(m){
 if(m.type==='welcome'){selfId=m.playerId;setNetStatus('ONLINE',true)}
 if(m.type==='roomCreated'||m.type==='joined'){room=m.room;selfId=m.playerId;isHost=!!m.isHost;localMode=false;ready=false;renderParty();toast((m.type==='roomCreated'?'تم إنشاء الغرفة ':'انضممت إلى الغرفة ')+(room?.code||''))}
 if(m.type==='roomState'){room=m.room;isHost=!!m.isHost;renderParty();syncRemotePlayers()}
 if(m.type==='roomsList')renderPublicRooms(m.rooms||[]);
 if(m.type==='missionStarted'){selectedStage=m.settings?.stage||selectedStage;difficulty=m.settings?.difficulty||difficulty;startGame(true)}
 if(m.type==='worldState'){objectiveItems=m.state?.itemsCollected||0;doorOpened=!!m.state?.doorOpened;updateObjective()}
 if(m.type==='ghostState'&&ghostRoot){ghostNetTarget={x:m.position.x,y:m.position.y,z:m.position.z,yaw:m.position.yaw||0}}
 if(m.type==='playerMoved'){updateRemotePlayer(m.player)}
 if(m.type==='playerLeft'){removeRemotePlayer(m.playerId)}
 if(m.type==='playerAction'){handleRemoteAction(m)}
 if(m.type==='signal')receiveSignal(m);
 if(m.type==='error')toast(m.message||'حدث خطأ في الاتصال');
}
function renderParty(){
 const ps=room?.players||[{id:'local',...publicProfile(),ready,host:true}];players=ps;
 $('partyCount').textContent=ps.length+' / 4';
 $('partySlots').innerHTML=Array.from({length:4},(_,i)=>{
  const p=ps[i];if(!p)return '<div class="party-slot"><i class="slot-icon">+</i><div class="slot-meta"><b>مكان شاغر</b><small>WAITING FOR PLAYER</small></div></div>';
  const me=p.id===selfId||p.id==='local';
  return '<div class="party-slot"><i class="slot-icon">'+escapeHtml((p.name||'?').slice(0,1).toUpperCase())+'</i><div class="slot-meta"><b>'+escapeHtml(p.name||'Player')+(me?' · أنت':'')+'</b><small>Lv. '+String(p.level||1).padStart(2,'0')+' · '+(p.platform==='mobile'?'جوال':'PC')+' · '+(p.ready?'جاهز':'ينتظر')+(p.host?' · HOST':'')+'</small></div></div>';
 }).join('');
 $('roomLabel').textContent=room?'الغرفة '+room.code+(room.private?' · خاصة':' · عامة'):'لا توجد غرفة نشطة';
 $('roomHint').textContent=room?(isHost?'أنت المضيف. شارك الكود مع أصدقائك.':'تم الاتصال بالغرفة. انتظر المضيف.'):'اتصل بخادم اللعب الجماعي لإنشاء غرف حقيقية لأربعة لاعبين.';
 $('roomCode').value=room?.code||'';$('startMission').disabled=!!room&&!isHost;
 $('readyText').textContent=room?(isHost?'ابدأ عندما يستعد الفريق.':'اضغط جاهز وانتظر المضيف.'):'اختر مرحلة وصعوبة ثم أنشئ غرفة أو جرّب منفرداً.';
 if($('hudPlayers'))$('hudPlayers').textContent=String(ps.length).padStart(2,'0')+' / 04';
 $('teamStrip').innerHTML=ps.map(p=>'<div class="team-mini"><i></i><span>'+escapeHtml(p.name||'Player')+' · Lv '+(p.level||1)+'</span></div>').join('');
}
function createRoom(privateRoom){if(ws?.readyState!==WebSocket.OPEN){dialog('networkDialog');toast('اتصل بالخادم أولاً');return}send({type:'createRoom',private:!!privateRoom,settings:{stage:selectedStage,difficulty},profile:publicProfile()})}
function joinRoom(code){if(ws?.readyState!==WebSocket.OPEN){dialog('networkDialog');return}send({type:'joinRoom',code:String(code||'').trim().toUpperCase(),profile:publicProfile()})}
function renderPublicRooms(list){$('publicRooms').innerHTML=list.length?list.map(r=>'<div class="room-item"><div><b>'+escapeHtml(r.code)+'</b><br><span>'+escapeHtml(r.hostName||'محقق')+' · '+(r.count||0)+'/4</span></div><button class="btn small" data-join="'+escapeHtml(r.code)+'">انضمام</button></div>').join(''):'<div class="tiny">لا توجد غرف عامة حالياً.</div>';$('publicRooms').querySelectorAll('[data-join]').forEach(b=>b.onclick=()=>{joinRoom(b.dataset.join);dialog('publicDialog',false)})}
function requestRooms(){if(ws?.readyState!==WebSocket.OPEN){toast('اتصل بالخادم أولاً لعرض الغرف');return}send({type:'listRooms'})}
function selectStage(n){selectedStage=clamp(n,1,6);document.querySelectorAll('.stage-choice').forEach(b=>b.classList.toggle('active',Number(b.dataset.stage)===selectedStage));$('stageDescription').textContent=CHAPTERS[selectedStage-1].desc;send({type:'settings',settings:{stage:selectedStage,difficulty}})}
function selectDifficulty(d){difficulty=d;document.querySelectorAll('.difficulty-choice').forEach(b=>b.classList.toggle('active',b.dataset.difficulty===d));$('difficultyNote').textContent=DIFFICULTIES[d].note;send({type:'settings',settings:{stage:selectedStage,difficulty}})}
function selectCharacter(n){selectedCharacter=n;profile.character=n;saveProfile();document.querySelectorAll('.character-choice').forEach(b=>b.classList.toggle('active',Number(b.dataset.character)===n));$('characterName').textContent=OPERATIVES[n].name;$('characterRole').textContent=OPERATIVES[n].role+' · '+OPERATIVES[n].arabic;buildPreviewCharacter();send({type:'character',character:n})}
$('username').value=profile.name||'Investigator';$('username').addEventListener('change',()=>{profile.name=$('username').value.trim().slice(0,18)||'Investigator';$('username').value=profile.name;saveProfile();renderParty()});
document.querySelectorAll('.stage-choice').forEach(b=>b.addEventListener('click',()=>selectStage(Number(b.dataset.stage))));
document.querySelectorAll('.difficulty-choice').forEach(b=>b.addEventListener('click',()=>selectDifficulty(b.dataset.difficulty)));
document.querySelectorAll('.character-choice').forEach(b=>b.addEventListener('click',()=>selectCharacter(Number(b.dataset.character))));
$('createPrivate').onclick=()=>createRoom(true);$('createPublic').onclick=()=>createRoom(false);
$('browsePublic').onclick=()=>{dialog('publicDialog');requestRooms()};$('refreshRooms').onclick=requestRooms;$('joinByCode').onclick=()=>joinRoom($('roomCode').value);
$('copyInvite').onclick=async()=>{if(!room?.code){toast('أنشئ غرفة أولاً');return}const url=location.origin+location.pathname+'?room='+room.code;try{await navigator.clipboard.writeText(url);toast('تم نسخ رابط الدعوة')}catch{toast('كود الغرفة: '+room.code)}};
$('readyToggle').onclick=()=>{ready=!ready;send({type:'ready',ready});$('readyToggle').textContent=ready?'إلغاء الجاهزية':'جاهز'};
$('startMission').onclick=()=>{if(room){if(!isHost){toast('المضيف هو من يبدأ المهمة');return}send({type:'startGame',settings:{stage:selectedStage,difficulty}})}else startGame(false)};
$('localPreview').onclick=()=>{room=null;localMode=true;renderParty();startGame(false)};
$('saveServer').onclick=()=>{serverUrl=$('serverUrl').value.trim();storage.set('tbn_server_url',serverUrl);dialog('networkDialog',false);connectServer()};
$('settingsOpen').onclick=()=>dialog('settingsDialog');$('helpOpen').onclick=()=>dialog('helpDialog');$('loadoutOpen').onclick=()=>{updateLoadoutPanel();dialog('loadoutDialog')};
$('progressInfo').onclick=()=>{const b=profile.badges||[];$('progressSummary').textContent='المستوى '+levelFor(profile.xp||0)+' · '+(profile.xp||0)+' XP إجمالي.';$('badgeList').innerHTML=(b.length?b:['أول خطوة','عين الصياد','روح الفريق','ناجي الليلة']).map(x=>'<div class="room-item"><b>'+escapeHtml(x)+'</b><span>'+(b.includes(x)?'مكتسبة':'مقفلة')+'</span></div>').join('');dialog('progressDialog')};
$('voiceToggle').onclick=toggleVoice;
document.querySelectorAll('.loadout-equip').forEach(b=>b.onclick=()=>{chooseTool(b.dataset.tool);dialog('loadoutDialog',false)});
$('enterLobby').onclick=()=>showScreen('lobby');$('skipIntro').onclick=()=>showScreen('lobby');
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>dialog(b.dataset.close,false));
$('returnLobby').onclick=()=>{gameActive=false;showScreen('lobby');$('gameUI').classList.remove('active');cleanupVoice()};
$('continueStage').onclick=()=>{selectedStage=Math.min(6,selectedStage+1);gameActive=false;showScreen('lobby');$('gameUI').classList.remove('active');selectStage(selectedStage)};
$('flashlightBtn').onclick=()=>{flashlightOn=!flashlightOn;setFlashlight()};
document.querySelectorAll('.tool-button').forEach(b=>b.onclick=()=>{selectedTool=b.dataset.tool;document.querySelectorAll('.tool-button').forEach(x=>x.classList.toggle('active',x===b));toast('الأداة: '+b.innerText.trim())});
$('interactBtn').onclick=doInteract;$('mobileInteract').onclick=doInteract;
if(serverUrl){$('serverUrl').value=serverUrl;connectServer()}
const queryRoom=new URLSearchParams(location.search).get('room');if(queryRoom)$('roomCode').value=queryRoom.slice(0,6).toUpperCase();
updateProfile();renderParty();if(!serverUrl)setNetStatus('SOLO SESSION · ONLINE NOT CONNECTED');selectStage(1);selectDifficulty('medium');updateLoadoutPanel();$('characterName').textContent=OPERATIVES[selectedCharacter].name;$('characterRole').textContent=OPERATIVES[selectedCharacter].role;setTimeout(()=>selectCharacter(selectedCharacter),0);
let loadPct=0;const loadTimer=setInterval(()=>{loadPct=Math.min(100,loadPct+10+Math.random()*18);$('loadProgress').style.width=loadPct+'%';$('loadPercent').textContent=Math.round(loadPct)+'%';if(loadPct>=100){clearInterval(loadTimer);setTimeout(()=>showScreen('intro'),200)}},90);

function updateLoadoutPanel(){$('loadoutAmmo').textContent=String(ammo).padStart(2,'0')+' / 04';document.querySelectorAll('.loadout-equip').forEach(b=>b.classList.toggle('active',b.dataset.tool===selectedTool));}
function addWorldCollider(x,z,halfW,halfD,id='prop'){worldColliders.push({x,z,halfW,halfD,id})}
function isPositionBlocked(x,z,radius=.28){if(x < -5.45+radius || x > 5.45-radius || z < -11.2+radius || z > 11.5-radius)return true;for(const c of worldColliders){if(c.id==='main-door'&&doorOpened)continue;const px=clamp(x,c.x-c.halfW,c.x+c.halfW),pz=clamp(z,c.z-c.halfD,c.z+c.halfD);if((x-px)*(x-px)+(z-pz)*(z-pz)<radius*radius)return true;}return false;}
function moveWithCollision(dx,dz){const ox=camera.position.x,oz=camera.position.z,nx=clamp(ox+dx,-5.45,5.45),nz=clamp(oz+dz,-11.2,11.5);if(!isPositionBlocked(nx,oz))camera.position.x=nx;if(!isPositionBlocked(camera.position.x,nz))camera.position.z=nz;}
function makeMat(color,roughness=.8,metalness=0){return new THREE.MeshStandardMaterial({color,roughness,metalness})}
function addBox(parent,x,y,z,w,h,d,mat){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);parent.add(m);return m}
function addLimb(parent,a,b,r1,r2,mat){const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),v=B.clone().sub(A),g=new THREE.CylinderGeometry(r2,r1,v.length(),9);const m=new THREE.Mesh(g,mat);m.position.copy(A.add(B).multiplyScalar(.5));m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());parent.add(m);return m}
function makeOperative(parent,index,scale=1){
 const c=OPERATIVES[index],g=new THREE.Group();parent.add(g);g.scale.setScalar(scale);
 const skin=makeMat(c.skin,.85),coat=makeMat(c.coat,.88),pants=makeMat(0x242728,.92),boots=makeMat(0x141517,.75,.15),hair=makeMat(c.hair,.92),gear=makeMat(0x15191b,.6,.1),accent=makeMat(c.accent,.45,.1);
 const torso=addBox(g,0,1.24,0,.58,.72,.31,coat);const vest=addBox(g,0,1.28,-.17,.48,.5,.035,gear);
 addBox(g,0,1.05,-.19,.42,.12,.045,accent);
 const neck=new THREE.Mesh(new THREE.CylinderGeometry(.09,.1,.15,10),skin);neck.position.y=1.67;g.add(neck);
 const head=new THREE.Mesh(new THREE.SphereGeometry(.18,16,12),skin);head.scale.set(.87,1.12,.92);head.position.y=1.86;g.add(head);
 const hairCap=new THREE.Mesh(new THREE.SphereGeometry(.182,16,10,0,Math.PI*2,0,Math.PI*.55),hair);hairCap.position.set(0,1.91,.01);g.add(hairCap);
 const leftArm=addLimb(g,[-.34,1.48,0],[-.42,.86,-.03],.105,.075,coat),rightArm=addLimb(g,[.34,1.48,0],[.42,.88,-.05],.105,.075,coat);
 for(const x of [-.42,.42]){const hand=new THREE.Mesh(new THREE.SphereGeometry(.075,10,8),skin);hand.position.set(x,.82,-.04);g.add(hand)}
 for(const x of [-.17,.17]){addBox(g,x,.59,0,.23,.5,.25,pants);addBox(g,x,.23,-.03,.2,.13,.35,boots);addBox(g,x,.42,-.015,.21,.12,.24,gear)}
 const backpack=addBox(g,0,1.34,.21,.39,.52,.2,gear);backpack.rotation.x=-.05;
 // chest strap and utility tools
 const strap=addBox(g,-.14,1.32,-.199,.07,.57,.026,accent);strap.rotation.z=-.22;
 for(let k=0;k<3;k++)addBox(g,.16,1.22-k*.12,-.22,.09,.07,.028,gear);
 g.userData={torso,leftArm,rightArm,head,index};return g;
}
function buildPreviewCharacter(){
 if(!previewRoot)return;while(previewRoot.children.length)previewRoot.remove(previewRoot.children[0]);
 const pedestal=new THREE.Mesh(new THREE.BoxGeometry(5.25,.09,1.1),makeMat(0x211f1d,.38,.5));pedestal.position.set(0,.02,0);previewRoot.add(pedestal);
 const roster=[];
 for(let i=0;i<4;i++){
  const rig=makeOperative(previewRoot,i,.88);rig.position.set((i-1.5)*1.25,.08,0);rig.rotation.y= i===selectedCharacter ? 0.06 : Math.PI*0.04;rig.userData.idleOffset=i*.8;roster.push(rig);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(.38,.018,8,36),new THREE.MeshStandardMaterial({color:i===selectedCharacter?0xd1a16e:0x55504a,emissive:i===selectedCharacter?0x8f4527:0x111111,emissiveIntensity:i===selectedCharacter ? 0.7 : 0.1,metalness:.55,roughness:.4}));
  ring.rotation.x=Math.PI/2;ring.position.set((i-1.5)*1.25,.085,.05);previewRoot.add(ring);
 }
 previewRoot.userData.roster=roster;
 const glow=new THREE.PointLight(0xd4ad7b,2.1,7);glow.position.set(0,2.8,2.1);previewRoot.add(glow);
 camera.position.set(0,1.55,6.4);camera.lookAt(0,1.02,-.75);
}
function setup3D(){
 const canvas=$('sceneCanvas');renderer=new THREE.WebGLRenderer({canvas,antialias:!isMobile(),powerPreference:'high-performance',alpha:false});
 renderer.setPixelRatio(Math.min(devicePixelRatio,isMobile()?1.3:1.7));renderer.setSize(innerWidth,innerHeight);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 scene=new THREE.Scene();scene.background=new THREE.Color(0x080b10);scene.fog=new THREE.FogExp2(0x151a20,.035);
 camera=new THREE.PerspectiveCamera(72,innerWidth/innerHeight,.07,90);camera.position.set(0,1.65,5);clock=new THREE.Clock();
 scene.add(new THREE.HemisphereLight(0x9baab9,0x211a17,.52));
 const key=new THREE.DirectionalLight(0x8e9ead,1.15);key.position.set(-4,9,-7);key.castShadow=true;key.shadow.mapSize.set(1024,1024);scene.add(key);
 previewRoot=new THREE.Group();previewRoot.position.set(0,-.05,-1);scene.add(previewRoot);buildPreviewCharacter();
 buildEnvironment(1,false);window.addEventListener('resize',resize3D);renderer.setAnimationLoop(render3D);
}
function buildEnvironment(chapter,inGame){
 while(worldGroup?.children?.length)worldGroup.remove(worldGroup.children[0]);
 if(!worldGroup){worldGroup=new THREE.Group();scene.add(worldGroup)}
 if(ghostRoot){scene.remove(ghostRoot);ghostRoot=null}
 const floor=new THREE.MeshPhysicalMaterial({color:chapter===6?0x202a31:chapter===5?0x2d3436:0x30251e,roughness:chapter>=5?.22:.48,metalness:chapter>=5?.12:.06,clearcoat:chapter>=5?.85:.18,clearcoatRoughness:.16}),wall=makeMat(chapter===6?0x354047:chapter===5?0x34383a:0x48403a,.9),wood=makeMat(0x35241c,.72),dark=makeMat(0x171516,.94),metal=new THREE.MeshPhysicalMaterial({color:0x5d5d57,roughness:.3,metalness:.78,clearcoat:.35}),gold=makeMat(0x97754e,.38,.5);
 addBox(worldGroup,0,-.14,0,13,.28,26,floor);
 if(chapter!==6){
  addBox(worldGroup,-6.35,1.55,-1,.3,3.1,24,wall);addBox(worldGroup,6.35,1.55,-1,.3,3.1,24,wall);
  addBox(worldGroup,0,3.12,-1,12.8,.25,24,makeMat(0x252322,.96));addBox(worldGroup,0,1.55,-13,12.8,3.1,.3,wall);
  for(let z=-11;z<=9;z+=2){for(const x of [-6.15,6.15])addBox(worldGroup,x,.72,z,.13,1.4,.14,wood)}
  for(let y=0;y<2;y++)for(let x=-5.7;x<=5.7;x+=1.15)addBox(worldGroup,x,.35+y*.18,-1,.04,.22,.04,wood);
  for(let z=-10;z<10;z+=2.3){addBox(worldGroup,-6.18,1.45,z,.07,1.1,1.9,wood);addBox(worldGroup,6.18,1.45,z,.07,1.1,1.9,wood)}
 }
 for(let z=-11;z<10;z+=.85)addBox(worldGroup,0,.005,z,12,.016,.025,wood);
 // chapter dressing
 const wallPictures=chapter===3?4:2;
 for(let i=0;i<wallPictures;i++){let side=i%2?6.12:-6.12,z=-8+Math.floor(i/2)*5;let frame=addBox(worldGroup,side,2,z,.08,1.15,1.0,gold);let canvas=addBox(worldGroup,side+(side<0?.055:-.055),2,z,.045,.96,.8,makeMat([0x272125,0x40352d,0x1e2528,0x362024][i],.95));}
 // stair landmark at right with guiding red lamp
 for(let i=0;i<10;i++){let s=addBox(worldGroup,3.55,.12+i*.22,-7+i*.72,2.7,.22,.72,wood);s.rotation.x=-.08}
 let rail=addBox(worldGroup,4.95,1.35,-3.7,.09,2.45,7,metal);rail.rotation.x=-.22;
 let neon=new THREE.PointLight(0xb92431,2.6,9);neon.position.set(5.9,2.1,-3.8);worldGroup.add(neon);addBox(worldGroup,6.12,2,-3.8,.08,.5,.12,makeMat(0xff2d3a,.2));
 // doors, side tables, bookcases and crates
 const d= new THREE.Group();d.position.set(-3.2,0,-5.8);worldGroup.add(d);addBox(d,0,1,0,1.65,2.1,.17,wood);for(let y of [.48,1.55])addBox(d,0,y,-.1,1.2,.62,.03,dark);addBox(d,.65,1,.1,.07,.13,.07,gold);
 addBox(worldGroup,-4.85,.75,-2.6,1.3,.13,.7,wood);addBox(worldGroup,-4.85,1.25,-2.6,.08,.85,.08,metal);
 addBox(worldGroup,4.9,.72,2.5,1.1,1.35,.9,wood);
 if(chapter===2){
  // Kitchen: island, sink, stove, cold-storage unit and hanging cookware.
  addBox(worldGroup,-2.9,.62,-5.7,3.1,.18,1.25,wood);addBox(worldGroup,-2.9,1.03,-5.7,3.05,.66,1.18,makeMat(0x56504a,.42,.28));
  addBox(worldGroup,-2.9,1.42,-5.7,3.15,.08,1.3,metal);
  addBox(worldGroup,-5.35,1.2,-9,.8,2.35,1.05,metal);addBox(worldGroup,-5.35,2.42,-9,.86,.12,1.1,dark);
  for(let i=0;i<4;i++){addBox(worldGroup,1.5+i*.92,2.48,-10.1,.07,.07,.7,metal);addBox(worldGroup,1.5+i*.92,2.14,-10.1,.42,.48,.045,dark)}
  for(let i=0;i<5;i++){const jar=new THREE.Mesh(new THREE.CylinderGeometry(.13,.15,.42,12),makeMat(i%2?0x77736a:0x8c6c50,.35));jar.position.set(-4.6+i*.46,1.28,-5.7);worldGroup.add(jar)}
 }
 if(chapter===3){
  // Cursed gallery: portraits, a central viewing plinth and cold candle pools.
  addBox(worldGroup,0,.52,-5.2,1.25,1.04,.9,wood);
  for(let i=0;i<3;i++){const frame=addBox(worldGroup,-5.95,2.05,-8+i*5.3,.08,1.5,1.15,gold);const face=addBox(worldGroup,-5.89,2.05,-8+i*5.3,.035,1.28,.94,makeMat([0x211b22,0x4b332c,0x252c31][i],.95));}
  for(let x of [-4.5,4.5]){const candle=new THREE.PointLight(0xd99b62,.8,4);candle.position.set(x,2.25,-5.8);worldGroup.add(candle)}
 }
 if(chapter===4){
  // Upper landing and a second flight make the stairwell feel like a distinct space.
  addBox(worldGroup,4.7,2.55,-5.1,3.1,.18,5.4,wood);
  for(let i=0;i<8;i++){addBox(worldGroup,4.2,.3+i*.29,-10.3+i*.56,2.25,.2,.58,wood)}
  addBox(worldGroup,5.95,2.9,-5.1,.12,1.0,5.3,metal);
  const flicker=new THREE.PointLight(0xb52a35,1.5,6);flicker.position.set(4.8,2.85,-6.1);worldGroup.add(flicker);
 }
 if(chapter===5){
  // Industrial basement: pipe runs, tank, two washer drums and wet floor grates.
  let pipeMat=metal;for(let i=0;i<6;i++){let p=addBox(worldGroup,-5.8,2.3,-9+i*3,.13,.13,2,pipeMat);p.rotation.x=.04}
  addBox(worldGroup,4.5,1.25,-8,1.15,2.5,1.15,metal);
  for(let i=0;i<2;i++){addBox(worldGroup,-3.7+i*1.55,.9,-7.7,1.25,1.7,1.15,metal);const drum=new THREE.Mesh(new THREE.CylinderGeometry(.38,.38,.12,24),makeMat(0x22272a,.3,.8));drum.rotation.z=Math.PI/2;drum.position.set(-3.7+i*1.55,.95,-7.1);worldGroup.add(drum)}
  for(let i=0;i<8;i++)addBox(worldGroup,-5.4+i*1.5,.015,2.4,.035,.025,5.8,metal);
 }
 if(chapter===6){
  // Rain-soaked courtyard: exposed stone path, dead trees, ritual markers and drifting fog.
  const stone=makeMat(0x4b5355,.95),bark=makeMat(0x191d1d,.98);
  for(let i=0;i<7;i++){const x=-5.2+i*1.7;addBox(worldGroup,x,.025,5.4+(i%2)*.28,1.15,.06,.82,stone)}
  for(const x of [-5.5,5.5]){const trunk=addBox(worldGroup,x,2.1,-4,.32,4.2,.38,bark);trunk.rotation.z=x<0?-.13:.13;for(let i=0;i<4;i++){const limb=addBox(worldGroup,x+(i-1.5)*.45,4.1,-4,.13,1.7,.14,bark);limb.rotation.z=(i-1.5)*.3}}
  for(let i=0;i<6;i++){const marker=addBox(worldGroup,Math.cos(i*Math.PI/3)*3.1,.45,-7+Math.sin(i*Math.PI/3)*2.4,.28,.9,.28,gold);marker.rotation.y=i*.4}
  scene.fog=new THREE.FogExp2(0x24313a,.052);
  const rainMat=new THREE.LineBasicMaterial({color:0x92aabd,transparent:true,opacity:.38});const points=[];
  for(let i=0;i<280;i++){let x=(Math.random()-.5)*25,y=Math.random()*9,z=(Math.random()-.5)*28;points.push(new THREE.Vector3(x,y,z),new THREE.Vector3(x-.07,y-.5,z))}
  rainGroup=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),rainMat);worldGroup.add(rainGroup);
 }else {scene.fog=new THREE.FogExp2(0x151a20,chapter===5?.06:.035)}
 // collectible seal shards
 worldCollectibles=[];
 for(let i=0;i<3;i++){const x=-3.8+i*3.8,z=-3.3+(i%2)*2.4;let m=new THREE.Mesh(new THREE.OctahedronGeometry(.19,0),new THREE.MeshStandardMaterial({color:0xd1a86c,emissive:0x6b3118,emissiveIntensity:.85,metalness:.7,roughness:.25}));m.position.set(x,.9,z);m.userData={id:'seal-'+i,collected:false};worldGroup.add(m);worldCollectibles.push(m)}
 let lamp=new THREE.PointLight(0xdba96b,2.2,9);lamp.position.set(-2.6,2.6,-7);worldGroup.add(lamp);let blue=new THREE.PointLight(0x8eaec3,.7,12);blue.position.set(0,2.2,-11);worldGroup.add(blue);
 // A chapter-specific entity appears in every mission; its hue and haunt point vary by location.
 ghostRoot=makeGhost();
 const entityTints=[0xbac8c8,0xb6c4c0,0xc5b6c5,0xaebbc9,0x9db4ba,0xd1c6b6];
 ghostRoot.traverse(o=>{if(o.isMesh&&o.material?.color)o.material.color.setHex(entityTints[chapter-1])});
 ghostRoot.position.set(chapter===2?-3.8:chapter===4?3.4:0,1,chapter===6?-8.1:-8.6);
 worldGroup.add(ghostRoot);ghostRoot.visible=!inGame;
 if(chapter===3){let table=addBox(worldGroup,0,.55,-3,.9,1.1,.7,wood);let candle=new THREE.PointLight(0xf6b76c,1.2,3);candle.position.set(0,1.25,-3);worldGroup.add(candle)}
 if(chapter===6){const ritual= new THREE.Mesh(new THREE.TorusGeometry(1.2,.035,10,60),new THREE.MeshStandardMaterial({color:0xb72b33,emissive:0x63121b,emissiveIntensity:1.3}));ritual.rotation.x=Math.PI/2;ritual.position.set(0,.035,-8);worldGroup.add(ritual)}
}
function makeGhost(){return makeGhostV2()}
function makeGhostV2(){
 const g=new THREE.Group();
 const veil=new THREE.MeshPhysicalMaterial({color:0x9ba7a5,roughness:.88,metalness:.04,transparent:true,opacity:.72,side:THREE.DoubleSide,emissive:0x1d3038,emissiveIntensity:.32});
 const skin=new THREE.MeshPhysicalMaterial({color:0x78817f,roughness:.9,transparent:true,opacity:.82,side:THREE.DoubleSide});
 const bone=new THREE.MeshStandardMaterial({color:0x4b5555,roughness:.95,emissive:0x101d20,emissiveIntensity:.2});
 const dark=new THREE.MeshStandardMaterial({color:0x090d10,roughness:1});
 const eyeMat=new THREE.MeshBasicMaterial({color:0xcff7ff});
 const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.19,.55,7,14),skin);torso.position.y=1.12;g.add(torso);
 const robePoints=[new THREE.Vector2(.12,.12),new THREE.Vector2(.16,.28),new THREE.Vector2(.22,.52),new THREE.Vector2(.29,.82),new THREE.Vector2(.26,1.08),new THREE.Vector2(.19,1.38),new THREE.Vector2(.14,1.58),new THREE.Vector2(.11,1.65)];
 const robe=new THREE.Mesh(new THREE.LatheGeometry(robePoints,36),veil);robe.position.y=.05;robe.scale.set(1.12,1,1);g.add(robe);
 const head=new THREE.Mesh(new THREE.SphereGeometry(.205,24,18),skin);head.scale.set(.82,1.24,.9);head.position.set(0,1.78,-.015);g.add(head);
 const eyeL=new THREE.Mesh(new THREE.SphereGeometry(.047,12,10),dark),eyeR=eyeL.clone();eyeL.position.set(-.075,1.81,-.185);eyeR.position.set(.075,1.81,-.185);g.add(eyeL,eyeR);
 const glowL=new THREE.Mesh(new THREE.SphereGeometry(.018,10,8),eyeMat),glowR=glowL.clone();glowL.position.set(-.075,1.81,-.221);glowR.position.set(.075,1.81,-.221);g.add(glowL,glowR);
 const mouth=new THREE.Mesh(new THREE.SphereGeometry(.055,12,8),dark);mouth.scale.set(.65,1.35,.28);mouth.position.set(0,1.65,-.185);g.add(mouth);
 for(let i=0;i<5;i++){const rib=new THREE.Mesh(new THREE.TorusGeometry(.19-i*.012,.018,7,28,Math.PI),bone);rib.rotation.x=Math.PI/2;rib.position.set(0,1.38-i*.13,-.015);g.add(rib)}
 for(let i=0;i<5;i++){const vertebra=new THREE.Mesh(new THREE.SphereGeometry(.034,8,8),bone);vertebra.position.set(0,1.42-i*.13,.17);g.add(vertebra)}
 const upperL=addLimb(g,[-.22,1.43,0],[-.43,1.12,-.02],.095,.075,skin);
 const lowerL=addLimb(g,[-.43,1.12,-.02],[-.53,.76,-.12],.075,.052,veil);
 const upperR=addLimb(g,[.22,1.43,0],[.43,1.13,-.02],.095,.075,skin);
 const lowerR=addLimb(g,[.43,1.13,-.02],[.68,1.34,-.16],.075,.05,veil);
 for(const [x,y,z] of [[-.43,1.12,-.02],[.43,1.13,-.02]]){const joint=new THREE.Mesh(new THREE.SphereGeometry(.075,12,10),bone);joint.position.set(x,y,z);g.add(joint)}
 const palmL=new THREE.Mesh(new THREE.SphereGeometry(.075,12,10),skin);palmL.position.set(-.53,.73,-.14);g.add(palmL);
 const palmR=new THREE.Mesh(new THREE.SphereGeometry(.075,12,10),skin);palmR.position.set(.7,1.34,-.18);g.add(palmR);
 for(let k=0;k<4;k++){addLimb(g,[-.56+k*.025,.72,-.17],[-.61+k*.065,.53-(k%2)*.03,-.2],.025,.012,veil);addLimb(g,[.72,1.34,-.2],[.83+k*.025,1.18-(k%2)*.035,-.24],.025,.012,veil)}
 const legL=addLimb(g,[-.11,.52,0],[-.17,.12,-.04],.085,.05,veil),legR=addLimb(g,[.11,.52,0],[.18,.14,-.02],.085,.05,veil);
 for(let i=0;i<3;i++)addLimb(g,[-.18+i*.17,.55,-.02],[-.28+i*.2,.04,-.1],.025,.008,veil);
 g.userData={upperL,lowerL,upperR,lowerR,legL,legR};return g;
}
function buildPlayerV2(){
 if(playerRoot)scene.remove(playerRoot);playerRoot=new THREE.Group();scene.add(playerRoot);playerRoot.userData.avatar=makeOperative(playerRoot,selectedCharacter,1);playerRoot.visible=false;
 const vm=new THREE.Group();camera.add(vm);viewWeapon=vm;const sleeve=makeMat(OPERATIVES[selectedCharacter].coat),skin=makeMat(OPERATIVES[selectedCharacter].skin),metal=makeMat(0x252b30,.3,.82),rubber=makeMat(0x111518,.8);
 const hand=new THREE.Mesh(new THREE.SphereGeometry(.12,12,10),skin);hand.position.set(.34,-.34,-.48);vm.add(hand);const sleeveMesh=addBox(vm,.29,-.29,-.3,.23,.26,.34,sleeve);sleeveMesh.rotation.z=-.2;
 const body=new THREE.Mesh(new THREE.CylinderGeometry(.075,.095,.42,18),metal);body.rotation.x=Math.PI/2;body.position.set(.34,-.35,-.68);vm.add(body);const ring=new THREE.Mesh(new THREE.CylinderGeometry(.095,.095,.06,18),makeMat(0x9da1a1,.24,.8));ring.rotation.x=Math.PI/2;ring.position.set(.34,-.35,-.89);vm.add(ring);const lens=new THREE.Mesh(new THREE.CircleGeometry(.075,20),new THREE.MeshBasicMaterial({color:0xffefc9}));lens.position.set(.34,-.35,-.925);vm.add(lens);
 const pistol=new THREE.Group();pistol.position.set(.24,-.39,-.55);vm.add(pistol);addBox(pistol,0,.03,-.13,.13,.14,.42,metal);addBox(pistol,0,-.1,-.02,.11,.2,.13,rubber);addBox(pistol,0,.1,-.18,.045,.035,.29,metal);pistol.visible=false;vm.userData={lens,pistol};
 flashlightMesh=body;flashSpot=new THREE.SpotLight(0xffe3b0,7,22,Math.PI/8,.4,1.25);flashSpot.position.set(.34,-.35,-.91);flashSpot.target.position.set(.34,-.35,-5);camera.add(flashSpot,flashSpot.target);setFlashlight();
}
// resize3D is declared in the core module and is already wired to window resize.
startGame=startGameV2;
doInteract=doInteractV2;
syncRemotePlayers=syncRemotePlayersV2;
updateRemotePlayer=updateRemotePlayerV2;
removeRemotePlayer=removeRemotePlayerV2;
handleRemoteAction=handleRemoteActionV2;
nearestCollectible=nearestCollectibleV2;
updateVoiceDistance=updateVoiceDistanceV2;
buildEnvironment=buildEnvironmentV2;
makeGhost=makeGhostV2;
buildPlayer=buildPlayerV2;
finishBoot();
