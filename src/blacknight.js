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
 if(m.type==='moveAck'&&camera&&gameActive){const dx=m.position.x-camera.position.x,dz=m.position.z-camera.position.z;if(Math.hypot(dx,dz)>.5){camera.position.x=m.position.x;camera.position.z=m.position.z;}}\n if(m.type==='playerMoved'){updateRemotePlayer(m.player)}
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
document.querySelectorAll('.tool-button').forEach(b=>b.onclick=()=>chooseTool(b.dataset.tool));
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
 const female=c.gender==='F';
 const skin=makeMat(c.skin,.82),coat=makeMat(c.coat,.72),pants=makeMat(0x242728,.84),boots=makeMat(0x141517,.6,.12),hair=makeMat(c.hair,.9),gear=makeMat(0x15191b,.55,.12),accent=makeMat(c.accent,.42,.18),rubber=makeMat(0x101416,.88),metal=makeMat(0x5d5d57,.34,.75);
 const addCapsule=(x,y,z,r,len,mat,stretch=[1,1,1])=>{const m=new THREE.Mesh(new THREE.CapsuleGeometry(r,len,6,12),mat);m.position.set(x,y,z);m.scale.set(...stretch);g.add(m);return m};
 // Layered field jacket, shaped torso and raised collar.
 addCapsule(0,1.25,0,female?.235:.27,.48,coat,[female?.93:1.04,1,.78]);
 addCapsule(0,1.28,-.155,female?.19:.22,.34,gear,[1,.95,.24]);
 const collar=addBox(g,0,1.62,-.015,.34,.12,.32,gear);collar.rotation.x=-.12;
 addBox(g,0,1.02,-.12,.48,.1,.14,rubber);
 const belt=addBox(g,0,.93,-.13,.52,.09,.12,gear);addBox(g,0,.93,-.205,.12,.065,.035,accent);
 // Shoulder pads, stitched chest pockets and radio.
 for(const side of [-1,1]){
  const shoulder=new THREE.Mesh(new THREE.SphereGeometry(.15,14,10),coat);shoulder.scale.set(1,.72,.9);shoulder.position.set(side*(female?.27:.31),1.48,0);g.add(shoulder);
  const pouch=addBox(g,side*.17,1.23,-.225,.14,.17,.055,gear);pouch.rotation.z=side*.05;
  addBox(g,side*.17,1.23,-.258,.115,.025,.018,accent);
  const radio=addBox(g,side*.26,1.38,-.19,.075,.14,.06,metal);
  radio.rotation.z=side*.08;
 }
 // Neck, face, ears and a distinct haircut for each operative.
 const neck=new THREE.Mesh(new THREE.CylinderGeometry(.07,.09,.16,12),skin);neck.position.y=1.69;g.add(neck);
 const head=new THREE.Mesh(new THREE.SphereGeometry(.18,24,18),skin);head.scale.set(female?.88:.92,1.13,.94);head.position.set(0,1.86,-.01);g.add(head);
 const hairCap=new THREE.Mesh(new THREE.SphereGeometry(.19,20,14,0,Math.PI*2,0,Math.PI*.6),hair);hairCap.position.set(0,1.91,.015);g.add(hairCap);
 if(female){
  const leftHair=addCapsule(-.15,1.66,.015,.065,.28,hair,[1,1.1,.9]);leftHair.rotation.z=-.12;
  const rightHair=addCapsule(.15,1.66,.015,.065,.28,hair,[1,1.1,.9]);rightHair.rotation.z=.12;
  if(index===3){const tail=addCapsule(.02,1.55,.18,.06,.28,hair);tail.rotation.x=-.25}
 }else{
  const fringe=new THREE.Mesh(new THREE.SphereGeometry(.15,16,10),hair);fringe.scale.set(1,.42,.58);fringe.position.set(0,1.99,-.105);g.add(fringe);
  if(index===2){const beard=new THREE.Mesh(new THREE.SphereGeometry(.08,14,10),hair);beard.scale.set(1,.55,.45);beard.position.set(0,1.73,-.14);g.add(beard)}
 }
 const eyeMat=makeMat(0x121619,.35),white=makeMat(0xc5bcb0,.6);
 for(const side of [-1,1]){
  const eye=new THREE.Mesh(new THREE.SphereGeometry(.026,10,8),white);eye.position.set(side*.067,1.87,-.173);g.add(eye);
  const pupil=new THREE.Mesh(new THREE.SphereGeometry(.012,8,8),eyeMat);pupil.position.set(side*.067,1.87,-.195);g.add(pupil);
  const brow=addBox(g,side*.067,1.915,-.17,.07,.018,.025,hair);brow.rotation.z=side*.04;
  const ear=new THREE.Mesh(new THREE.SphereGeometry(.045,10,8),skin);ear.position.set(side*.174,1.85,0);g.add(ear);
 }
 const nose=new THREE.Mesh(new THREE.SphereGeometry(.032,10,8),skin);nose.scale.set(.75,1,.75);nose.position.set(0,1.83,-.195);g.add(nose);
 const mouth=new THREE.Mesh(new THREE.BoxGeometry(.075,.012,.012),makeMat(0x503b39,.9));mouth.position.set(0,1.775,-.185);g.add(mouth);
 // Articulated arms with gloves and visible elbow joints.
 const leftUpper=addLimb(g,[-.29,1.47,0],[-.39,1.12,-.025],.11,.085,coat);
 const leftLower=addLimb(g,[-.39,1.12,-.025],[-.43,.84,-.08],.085,.06,coat);
 const rightUpper=addLimb(g,[.29,1.47,0],[.39,1.12,-.025],.11,.085,coat);
 const rightLower=addLimb(g,[.39,1.12,-.025],[.43,.84,-.08],.085,.06,coat);
 for(const side of [-1,1]){
  const elbow=new THREE.Mesh(new THREE.SphereGeometry(.083,12,10),coat);elbow.position.set(side*.39,1.12,-.025);g.add(elbow);
  const glove=new THREE.Mesh(new THREE.SphereGeometry(.07,12,10),rubber);glove.position.set(side*.43,.81,-.1);g.add(glove);
  for(let i=0;i<4;i++)addLimb(g,[side*(.44+i*.006),.8,-.12],[side*(.45+i*.025),.72,-.14],.022,.012,rubber);
 }
 // Tapered tactical trousers, knee pads and heavy boots.
 for(const side of [-1,1]){
  addLimb(g,[side*.15,.86,.015],[side*.17,.48,0],.135,.105,pants);
  addLimb(g,[side*.17,.48,0],[side*.18,.22,-.01],.105,.075,pants);
  const knee=new THREE.Mesh(new THREE.SphereGeometry(.11,12,10),gear);knee.scale.set(1,.65,.65);knee.position.set(side*.17,.47,-.075);g.add(knee);
  const boot=addCapsule(side*.18,.12,-.055,.095,.16,boots,[1,.7,1.45]);boot.rotation.x=-.08;
  addBox(g,side*.17,.27,-.08,.2,.055,.04,gear);
 }
 // Backpack, utility harness, stitched straps, patches and character-specific kit.
 const backpack=addCapsule(0,1.34,.2,.19,.38,gear,[1,1.15,.75]);
 for(const side of [-1,1]){const strap=addBox(g,side*.12,1.31,-.205,.045,.56,.025,accent);strap.rotation.z=-side*.2}
 for(let i=0;i<3;i++){const clip=addBox(g,-.18+i*.18,.99,-.21,.09,.08,.045,gear);clip.rotation.z=.04}
 if(index===1){const medkit=addBox(g,.25,1.18,.3,.28,.32,.18,makeMat(0xddd8ca,.75));medkit.rotation.z=-.05;addBox(g,.25,1.18,.205,.16,.04,.025,accent);addBox(g,.25,1.18,.205,.04,.16,.025,accent)}
 if(index===2){const tool=addBox(g,-.28,1.13,.18,.12,.38,.12,metalMat());tool.rotation.z=-.2}
 if(index===3){const strap=addBox(g,0,1.55,.22,.06,.36,.06,accent);strap.rotation.z=.1}
 g.userData={index,leftUpper,leftLower,rightUpper,rightLower,head,backpack};return g;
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

function buildPlayer(){
 if(playerRoot)scene.remove(playerRoot);playerRoot=new THREE.Group();scene.add(playerRoot);
 // Visible only in third person; first-person view model is separate.
 const avatar=makeOperative(playerRoot,selectedCharacter,.98);avatar.position.y=0;playerRoot.userData.avatar=avatar;
 const vm=new THREE.Group();camera.add(vm);viewWeapon=vm;
 const sleeve=makeMat(OPERATIVES[selectedCharacter].coat),skin=makeMat(OPERATIVES[selectedCharacter].skin),metal=makeMat(0x252b30,.3,.82),rubber=makeMat(0x111518,.8);
 const hand=new THREE.Mesh(new THREE.SphereGeometry(.12,12,10),skin);hand.position.set(.34,-.34,-.48);vm.add(hand);
 const sleeveMesh=addBox(vm,.29,-.29,-.3,.23,.26,.34,sleeve);sleeveMesh.rotation.z=-.2;
 // flashlight
 const body=new THREE.Mesh(new THREE.CylinderGeometry(.075,.095,.42,18),metal);body.rotation.x=Math.PI/2;body.position.set(.34,-.35,-.68);vm.add(body);
 const ring=new THREE.Mesh(new THREE.CylinderGeometry(.095,.095,.06,18),makeMat(0x9da1a1,.24,.8));ring.rotation.x=Math.PI/2;ring.position.set(.34,-.35,-.89);vm.add(ring);
 const lens=new THREE.Mesh(new THREE.CircleGeometry(.075,20),new THREE.MeshBasicMaterial({color:0xffebbf}));lens.position.set(.34,-.35,-.925);vm.add(lens);
 const pistol=new THREE.Group();pistol.position.set(.24,-.39,-.55);vm.add(pistol);addBox(pistol,0,.03,-.13,.13,.14,.42,metal);addBox(pistol,0,-.1,-.02,.11,.2,.13,rubber);addBox(pistol,0,.1,-.18,.045,.035,.29,metal);pistol.visible=false;
 vm.userData={flash:body,lens,hand,pistol,coat:sleeve};flashlightMesh=body;flashSpot=new THREE.SpotLight(0xffe3b0,7,22,Math.PI/8,.4,1.25);flashSpot.position.set(.34,-.35,-.91);flashSpot.target.position.set(.34,-.35,-5);camera.add(flashSpot);camera.add(flashSpot.target);
 playerRoot.visible=false;camera.position.set(0,1.66,5);camera.rotation.set(0,0,0);
}
function setFlashlight(){if(flashSpot){flashSpot.visible=flashlightOn;flashSpot.color.set(selectedTool==='uv'?0x9c82ff:0xffe3b0);flashSpot.intensity=selectedTool==='uv'?4.2:7;}if(viewWeapon)viewWeapon.userData.lens.material.color.set(flashlightOn?(selectedTool==='uv'?0x9c82ff:0xffefc9):0x2b2b2b);$('flashlightBtn').style.opacity=flashlightOn?'1':'.5';}
function resetStage(){
 if(scene.fog)scene.fog.density=.035;buildEnvironment(selectedStage,true);if(playerRoot)scene.remove(playerRoot);buildPlayer();
 camera.position.set(0,1.62,5.2);yaw=0;pitch=0;sanity=100;stamina=100;objectiveItems=0;doorOpened=false;scareDone=false;gameClock=CHAPTERS[selectedStage-1].time;flashlightOn=true;setFlashlight();
 $('hudStage').textContent=String(selectedStage).padStart(2,'0')+' / 06';$('objective').textContent=CHAPTERS[selectedStage-1].objective;$('sanityFill').style.width='100%';$('hudSanity').textContent='100%';
 $('wakeOverlay').classList.remove('active');void $('wakeOverlay').offsetWidth;$('wakeOverlay').classList.add('active');
}
function startGame(networked){
 localMode=!networked;gameActive=true;spectating=false;resetStage();showScreen(null);$('gameUI').classList.add('active');$('mobileControls').classList.toggle('active',isMobile());
 if(!networked)renderParty();
 initAudio();sound('wind');setTimeout(()=>{if(gameActive){sound('heartbeat');$('objective').textContent=CHAPTERS[selectedStage-1].objective}},900);
 if(networked)send({type:'playerAction',action:{kind:'spawn',character:selectedCharacter}});
}
function updateObjective(){$('objective').textContent=doorOpened?'افتح الباب الرئيسي وغادر المنزل.':CHAPTERS[selectedStage-1].objective+' ('+objectiveItems+'/3)'}
function nearestCollectible(){let best=null,dist=2.2;for(const o of worldCollectibles){if(!o.visible)continue;const p=o.position.clone();p.project(camera);if(p.z>1)continue;const d=Math.hypot(p.x,p.y);if(d<.35&&camera.position.distanceTo(o.position)<dist){best=o;dist=camera.position.distanceTo(o.position)}}return best}
function doInteract(){
 if(!gameActive)return;
 const item=nearestCollectible();
 if(item){if(localMode){item.visible=false;objectiveItems++;addXP(20,'جمع دليل');}else send({type:'collectItem',itemId:item.userData.id});sound('pickup');updateObjective();if(objectiveItems>=3){toast('اجتمعت رموز التطهير. افحص الباب.');sound('door')}return}
 const doorDistance=camera.position.distanceTo(new THREE.Vector3(0,1.2,-11.7));
 if(doorDistance<3.4&&objectiveItems>=3){if(localMode){doorOpened=true;completeChapter()}else send({type:'openDoor'});return}
 toast(objectiveItems<3?'تحتاج إلى جمع الرموز الثلاثة أولاً':'اقترب من الباب للتفاعل');
}
function completeChapter(){gameActive=false;addXP(120,'تطهير المرحلة');if(!(profile.badges||[]).includes('ناجي الليلة'))profile.badges=[...(profile.badges||[]),'أول خطوة'];$('endTitle').textContent='CHAPTER PURIFIED';$('endText').textContent='تم تطهير '+CHAPTERS[selectedStage-1].name+' بنجاح. حصلت على 120 XP.';showScreen('gameOver');$('gameUI').classList.remove('active');if(!localMode)send({type:'chapterComplete',stage:selectedStage})}
function failChapter(){gameActive=false;$('endTitle').textContent='INVESTIGATION LOST';$('endText').textContent='فقدت الفرقة اتزانها. أعد تنظيم الفريق وحاول مجدداً.';showScreen('gameOver');$('gameUI').classList.remove('active')}
function activateScare(){const now=performance.now();if(now-lastScare<16000)return;lastScare=now;fxShake=.6;$('jumpscare').classList.remove('active');void $('jumpscare').offsetWidth;$('jumpscare').classList.add('active');sound('scare');if(!localMode)send({type:'playerAction',action:{kind:'scare'}});sanity=Math.max(0,sanity-18);if(sanity<=0){spectating=true;toast('فقدت اتزانك — وضع المشاهدة');setTimeout(()=>{spectating=false;sanity=38},6000)}}
function handleRemoteAction(m){if(m.action?.kind==='scare')activateScare();if(m.action?.kind==='collect'){const obj=worldCollectibles.find(x=>x.userData.id===m.action.itemId);if(obj)obj.visible=false;objectiveItems=m.state?.itemsCollected??objectiveItems+1;updateObjective()}if(m.action?.kind==='doorOpened'){doorOpened=true;completeChapter()}}
function tickGame(dt,t){
 if(!gameActive)return;
 const d=DIFFICULTIES[difficulty],elapsed=dt;
 const moving=Math.hypot(move.x,move.z)>0.08||keys.size>0;
 const fast=keys.has('shift')&&stamina>4;const speed=(fast?3.65:2.4);
 if(!spectating){let ax=move.x,az=move.z;if(keys.has('w')||keys.has('arrowup'))az-=1;if(keys.has('s')||keys.has('arrowdown'))az+=1;if(keys.has('a')||keys.has('arrowleft'))ax-=1;if(keys.has('d')||keys.has('arrowright'))ax+=1;
  const len=Math.hypot(ax,az)||1;ax/=len;az/=len;
  if(Math.hypot(ax,az)>.01){const dx=(Math.cos(yaw)*ax+Math.sin(yaw)*az)*speed*dt,dz=(-Math.sin(yaw)*ax+Math.cos(yaw)*az)*speed*dt;moveWithCollision(dx,dz);walkPhase+=dt*9;if(t-lastStep>.42*(fast?.78:1)){sound('step');lastStep=t}camera.position.y=1.65+Math.sin(walkPhase*2)*.025;}
  stamina=clamp(stamina+(fast&&moving?-26:18)*dt,0,100);
 }
 // Low sanity increases heartbeat and vignette pressure as entity approaches.
 const chaseFactor=d.entity;
 const pulse=(Math.sin(t*2.4)+1)/2;
 $('sanityFill').style.width=sanity+'%';$('hudSanity').textContent=Math.round(sanity)+'%';
 camera.rotation.set(pitch,yaw,0,'YXZ');
 let targetDistance=ghostRoot?camera.position.distanceTo(ghostRoot.position):99;
 if(ghostRoot){
  const authoritative=!room||localMode||isHost;
  if(authoritative){
   const dx=camera.position.x-ghostRoot.position.x,dz=camera.position.z-ghostRoot.position.z;
   const dist=Math.max(.001,Math.hypot(dx,dz)),hunting=dist<10.5;
   if(hunting){
    const chaseSpeed=(.38+chaseFactor*.72)*(selectedStage>=5?1.12:1);
    ghostRoot.position.x+=dx/dist*chaseSpeed*dt;ghostRoot.position.z+=dz/dist*chaseSpeed*dt;
    ghostRoot.rotation.y=Math.atan2(dx,dz);
   }else{
    ghostRoot.position.x=Math.sin(t*.42)*.55;
    ghostRoot.position.z=-8.6+Math.sin(t*.7)*.7;
   }
   ghostRoot.position.y=1+Math.sin(t*1.4)*.13;
   ghostRoot.visible=dist<12||Math.sin(t*.25)>.92;
   if(room&&!localMode&&performance.now()-ghostSendAt>90){
    ghostSendAt=performance.now();
    send({type:'ghostState',position:{x:ghostRoot.position.x,y:ghostRoot.position.y,z:ghostRoot.position.z,yaw:ghostRoot.rotation.y}});
   }
  }else if(ghostNetTarget){
   const target=new THREE.Vector3(ghostNetTarget.x,ghostNetTarget.y,ghostNetTarget.z);
   ghostRoot.position.lerp(target,Math.min(1,dt*12));
   ghostRoot.rotation.y=ghostNetTarget.yaw;
   ghostRoot.visible=camera.position.distanceTo(ghostRoot.position)<13;
  }
  targetDistance=camera.position.distanceTo(ghostRoot.position);
 }
 if(targetDistance<7){sanity=clamp(sanity-d.sanity*dt*1.5,0,100);if(sanity<48&&Math.random()<dt*.12&&(localMode||!room||isHost))activateScare()}
 if(ghostRoot&&targetDistance<1.55&&(localMode||!room||isHost)){activateScare();ghostRoot.position.set(0,1,-8.6)}
 if(targetDistance>9&&sanity<100)sanity=clamp(sanity+dt*.7,0,100);
 gameClock-=dt;if(gameClock<=0){gameClock=0;failChapter()}
 const remain=Math.floor(gameClock);$('hudStage').textContent=String(selectedStage).padStart(2,'0')+' / 06';$('hudPlayers').textContent=String(players.length||1).padStart(2,'0')+' / 04';
 if(t-lastKnock>11+Math.random()*11){lastKnock=t;sound('knock')}
 if(!localMode&&performance.now()-lastMoveSend>55){lastMoveSend=performance.now();send({type:'move',position:{x:camera.position.x,z:camera.position.z,yaw}})}
}
function updateRemotePlayer(p){
 if(!p||p.id===selfId)return;let root=remoteRoots.get(p.id);if(!root){root=new THREE.Group();scene.add(root);makeOperative(root,Math.max(0,Math.min(3,p.character||0)),.96);remoteRoots.set(p.id,root)}
 root.position.set(p.position?.x||0,0,p.position?.z||0);root.rotation.y=p.position?.yaw||0;
}
function syncRemotePlayers(){for(const p of room?.players||[])if(p.position)updateRemotePlayer(p);const ids=new Set((room?.players||[]).map(p=>p.id));for(const id of remoteRoots.keys())if(!ids.has(id))removeRemotePlayer(id)}
function removeRemotePlayer(id){const r=remoteRoots.get(id);if(r){scene.remove(r);remoteRoots.delete(id)}}
function render3D(time){
 if(!renderer||!scene||!camera)return;const dt=Math.min(.04,clock.getDelta()),t=time*.001;
 if(gameActive)tickGame(dt,t);
 if(previewRoot){previewRoot.visible=!gameActive;previewRoot.rotation.y=Math.sin(t*.2)*.06;for(const [i,rig] of (previewRoot.userData.roster||[]).entries()){rig.position.y=.08+Math.sin(t*1.15+(rig.userData.idleOffset||0))*.018;rig.rotation.y=(i===selectedCharacter?-.06:.05)+Math.sin(t*.5+i)*.025;}}
 if(playerRoot&&gameActive){playerRoot.position.set(camera.position.x,0,camera.position.z);playerRoot.rotation.y=yaw}
 if(viewWeapon&&gameActive){viewWeapon.visible=true;viewWeapon.position.y=-.33+Math.sin(walkPhase*2)*.01;viewWeapon.userData.pistol.visible=selectedTool==='pistol';}
 if(ghostRoot&&ghostRoot.visible){const u=ghostRoot.userData;if(u.upperR)u.upperR.rotation.z=Math.sin(t*1.8)*.22;if(u.lowerR)u.lowerR.rotation.z=Math.sin(t*1.8+.6)*.15;if(u.upperL)u.upperL.rotation.z=-.08+Math.sin(t*1.2)*.08;if(u.lowerL)u.lowerL.rotation.z=Math.sin(t*1.2+.8)*.12;if(u.legL)u.legL.rotation.x=Math.sin(t*1.1)*.08;if(u.legR)u.legR.rotation.x=-Math.sin(t*1.1)*.08;}
 if(flashSpot){flashSpot.visible=flashlightOn&&gameActive;flashSpot.color.set(selectedTool==='uv'?0x9c82ff:0xffe3b0);flashSpot.intensity=(selectedTool==='uv'?4.2:7)+(Math.sin(t*3.8)>.995?Math.random()*3:0)}
 if(worldGroup?.userData?.flicker)worldGroup.userData.flicker.intensity=2.2+Math.max(0,Math.sin(t*8.4))*1.3;
 if(fxShake>0&&gameActive){camera.position.x+=(Math.random()-.5)*fxShake*.06;camera.position.y+=(Math.random()-.5)*fxShake*.04;fxShake=Math.max(0,fxShake-dt*1.7)}
 renderer.render(scene,camera);
}
function resize3D(){if(!renderer||!camera)return;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setPixelRatio(Math.min(devicePixelRatio,isMobile()?1.3:1.7));renderer.setSize(innerWidth,innerHeight)}
function setupControls(){
 window.addEventListener('keydown',e=>{keys.add(e.key.toLowerCase());if(e.key==='e'||e.key===' ')doInteract();if(e.key==='1')chooseTool('flashlight');if(e.key==='2')chooseTool('uv');if(e.key==='3')chooseTool('purifier');if(e.key==='4')chooseTool('salt');if(e.key==='5')chooseTool('pistol')});
 window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
 const canvas=$('sceneCanvas');
 canvas.addEventListener('click',()=>{if(gameActive&&!isMobile()&&canvas.requestPointerLock)canvas.requestPointerLock()});
 document.addEventListener('pointerlockchange',()=>{pointerLocked=document.pointerLockElement===canvas});
 document.addEventListener('mousemove',e=>{if(pointerLocked&&gameActive){yaw-=e.movementX*.0025;pitch=clamp(pitch-e.movementY*.0025,-1.2,1.2)}});
document.addEventListener('mousedown',e=>{if(gameActive&&pointerLocked&&e.button===0&&selectedTool==='pistol')shoot()});
 $('lookZone').addEventListener('pointerdown',e=>{if(!gameActive)return;lookPointer=e.pointerId;lastPointer={x:e.clientX,y:e.clientY};$('lookZone').setPointerCapture(e.pointerId)});
 $('lookZone').addEventListener('pointermove',e=>{if(e.pointerId!==lookPointer||!lastPointer)return;yaw-=(e.clientX-lastPointer.x)*.004;pitch=clamp(pitch-(e.clientY-lastPointer.y)*.004,-1.2,1.2);lastPointer={x:e.clientX,y:e.clientY}});
 $('lookZone').addEventListener('pointerup',e=>{if(e.pointerId===lookPointer)lookPointer=null});
 $('joyBase').addEventListener('pointerdown',e=>{if(!gameActive)return;joyPointer=e.pointerId;$('joyBase').setPointerCapture(e.pointerId);moveJoy(e)});
 $('joyBase').addEventListener('pointermove',e=>{if(e.pointerId===joyPointer)moveJoy(e)});
 $('joyBase').addEventListener('pointerup',e=>{if(e.pointerId===joyPointer){joyPointer=null;move={x:0,z:0};$('joyKnob').style.transform='translate(-50%,-50%)'}});
}
function moveJoy(e){const r=$('joyBase').getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),d=Math.hypot(dx,dy),scale=Math.min(1,d/(r.width*.36));joystickAxis={x:dx/(d||1)*scale,y:dy/(d||1)*scale};move={x:joystickAxis.x,z:joystickAxis.y};$('joyKnob').style.transform='translate(calc(-50% + '+joystickAxis.x*27+'px),calc(-50% + '+joystickAxis.y*27+'px))'}
function chooseTool(name){selectedTool=name;document.querySelectorAll('.tool-button').forEach(b=>b.classList.toggle('active',b.dataset.tool===name));if(viewWeapon){viewWeapon.userData.pistol.visible=name==='pistol';if(viewWeapon.userData.lens)viewWeapon.userData.lens.material.color.set(name==='uv'&&flashlightOn?0x9c82ff:(flashlightOn?0xffefc9:0x2b2b2b));}if(flashSpot){flashSpot.color.set(name==='uv'?0x9c82ff:0xffe3b0);flashSpot.intensity=name==='uv'?4.2:7;flashSpot.visible=flashlightOn;}updateLoadoutPanel();toast('الأداة المحددة: '+({flashlight:'الكشاف',uv:'مصباح UV',purifier:'أداة التطهير',salt:'الملح',pistol:'المسدس'}[name]||name))}

function shoot(){
 if(!gameActive)return;
 if(ammo<=0){toast('لا توجد ذخيرة');return}
 ammo--;sound('shot');toast('طلقات متبقية: '+ammo);
 if(ghostRoot&&camera.position.distanceTo(ghostRoot.position)<7){
  ghostRoot.position.z-=1.8;sanity=clamp(sanity+4,0,100);fxShake=.12;
  toast('أبطأت الكيان مؤقتاً — الطلقات ليست تطهيراً');
 }
 if(viewWeapon?.userData?.lens){viewWeapon.userData.lens.material.color.set(0xffb45c);setTimeout(()=>{if(viewWeapon?.userData?.lens)viewWeapon.userData.lens.material.color.set(flashlightOn?0xffefc9:0x2b2b2b)},90)}
}
function initAudio(){if(audioCtx)return;try{audioCtx=new (window.AudioContext||window.webkitAudioContext)();masterGain=audioCtx.createGain();masterGain.gain.value=(Number($('audioVolume').value)||75)/100;masterGain.connect(audioCtx.destination);const osc=audioCtx.createOscillator(),gain=audioCtx.createGain(),filter=audioCtx.createBiquadFilter();osc.type='sawtooth';osc.frequency.value=42;filter.type='lowpass';filter.frequency.value=110;gain.gain.value=.018;osc.connect(filter).connect(gain).connect(masterGain);osc.start();ambientOsc=[osc,gain,filter]}catch{}}
function tone(freq,duration,type='sine',vol=.12,slide=1){if(!audioCtx)return;const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type=type;o.frequency.setValueAtTime(freq,audioCtx.currentTime);o.frequency.exponentialRampToValueAtTime(Math.max(20,freq*slide),audioCtx.currentTime+duration);g.gain.setValueAtTime(.0001,audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(vol,audioCtx.currentTime+.015);g.gain.exponentialRampToValueAtTime(.0001,audioCtx.currentTime+duration);o.connect(g).connect(masterGain);o.start();o.stop(audioCtx.currentTime+duration+.03)}
function noise(duration,vol=.1,filterFreq=800){if(!audioCtx)return;const n=Math.floor(audioCtx.sampleRate*duration),b=audioCtx.createBuffer(1,n,audioCtx.sampleRate),d=b.getChannelData(0);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*(1-i/n);const s=audioCtx.createBufferSource(),f=audioCtx.createBiquadFilter(),g=audioCtx.createGain();s.buffer=b;f.type='lowpass';f.frequency.value=filterFreq;g.gain.value=vol;s.connect(f).connect(g).connect(masterGain);s.start()}
function sound(kind){if(!audioCtx)return;switch(kind){case'step':tone(88,.09,'triangle',.06,.7);noise(.06,.045,300);break;case'knock':tone(58,.18,'triangle',.18,.6);setTimeout(()=>tone(52,.15,'triangle',.13,.6),190);break;case'door':noise(.45,.17,250);tone(72,.32,'sawtooth',.07,.6);break;case'pickup':tone(560,.12,'sine',.09,1.4);tone(740,.16,'sine',.06,1.1);break;case'shot':tone(92,.13,'sawtooth',.25,.32);noise(.18,.19,2200);break;case'heartbeat':tone(52,.19,'sine',.18,.6);setTimeout(()=>tone(47,.18,'sine',.13,.6),210);break;case'wind':noise(2,.09,180);break;case'scare':tone(155,.7,'sawtooth',.28,.25);noise(.55,.26,1800);if(masterGain){masterGain.gain.setTargetAtTime(.3,audioCtx.currentTime,.03);masterGain.gain.setTargetAtTime(.65,audioCtx.currentTime+1,.5)}break;}}
async function toggleVoice(){
 if(!room||ws?.readyState!==WebSocket.OPEN){toast('المحادثة القريبة تتطلب غرفة متصلة');return}
 if(!voiceEnabled){try{localStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});voiceEnabled=true;$('voiceToggle').textContent='إيقاف المحادثة الصوتية';$('voiceStatus').textContent='الميكروفون نشط — يتم إنشاء اتصالات قريبة مع أعضاء الغرفة.';await startPeerConnections()}catch(e){toast('تعذر تشغيل الميكروفون: '+e.message)}}
 else{voiceEnabled=false;localStream?.getTracks().forEach(t=>t.stop());localStream=null;for(const pc of peers.values())pc.close();peers.clear();$('voiceToggle').textContent='تفعيل المحادثة الصوتية';$('voiceStatus').textContent='المحادثة الصوتية متوقفة.'}
}
async function startPeerConnections(){for(const p of room?.players||[])if(p.id!==selfId&&!peers.has(p.id)){const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});peers.set(p.id,pc);localStream.getTracks().forEach(t=>pc.addTrack(t,localStream));pc.onicecandidate=e=>{if(e.candidate)send({type:'signal',to:p.id,data:{candidate:e.candidate}})};pc.ontrack=e=>{let audio=audioEls.get(p.id);if(!audio){audio=new Audio();audio.autoplay=true;audioEls.set(p.id,audio)}audio.srcObject=e.streams[0];audio.play().catch(()=>{});updateVoiceDistance()};pc.onnegotiationneeded=async()=>{try{const offer=await pc.createOffer();await pc.setLocalDescription(offer);send({type:'signal',to:p.id,data:{description:pc.localDescription}})}catch{}}}}
async function receiveSignal(m){if(!voiceEnabled)return;let pc=peers.get(m.from);if(!pc){pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});peers.set(m.from,pc);localStream?.getTracks().forEach(t=>pc.addTrack(t,localStream));pc.onicecandidate=e=>{if(e.candidate)send({type:'signal',to:m.from,data:{candidate:e.candidate}})};pc.ontrack=e=>{let a=audioEls.get(m.from);if(!a){a=new Audio();a.autoplay=true;audioEls.set(m.from,a)}a.srcObject=e.streams[0];a.play().catch(()=>{});updateVoiceDistance()}}try{if(m.data.description){await pc.setRemoteDescription(m.data.description);if(m.data.description.type==='offer'){const answer=await pc.createAnswer();await pc.setLocalDescription(answer);send({type:'signal',to:m.from,data:{description:pc.localDescription}})}}else if(m.data.candidate)await pc.addIceCandidate(m.data.candidate)}catch(e){console.warn('Voice signaling error',e)}}
function updateVoiceDistance(){if(!gameActive)return;for(const [id,a] of audioEls){const p=(room?.players||[]).find(x=>x.id===id);if(!p?.position)continue;const d=Math.hypot((p.position.x||0)-camera.position.x,(p.position.z||0)-camera.position.z);a.volume=clamp(1-d/15,0,1)}}
function cleanupVoice(){for(const pc of peers.values())pc.close();peers.clear();for(const a of audioEls.values())a.pause();audioEls.clear();localStream?.getTracks().forEach(t=>t.stop());localStream=null;voiceEnabled=false}
function initGame(){try{setup3D();setupControls();return true}catch(e){console.error(e);$('loadPercent').textContent='تعذر إنشاء المشهد: '+e.message;return false}}
function resize3DBackup(){if(!renderer||!camera)return;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setPixelRatio(Math.min(devicePixelRatio,isMobile()?1.3:1.7));renderer.setSize(innerWidth,innerHeight)}
$('audioVolume').addEventListener('input',()=>{if(masterGain)masterGain.gain.value=Number($('audioVolume').value)/100});
$('qualitySetting').addEventListener('change',()=>{if(renderer){const q=$('qualitySetting').value;renderer.setPixelRatio(Math.min(devicePixelRatio,q==='high'?1.7:q==='medium'?1.3:1));renderer.shadowMap.enabled=q!=='low';resize3D()}});
if(!initGame()){toast('تعذر إنشاء الرسوميات. تحقق من دعم WebGL واتصال الإنترنت.')}

function finishBoot(){
  if(!renderer||!scene)return;
  buildEnvironment(1,false);
  buildPlayer();
  renderer.setAnimationLoop(render3D);
  $('sceneCanvas').style.cursor='crosshair';
  $('interactBtn').classList.add('show');
  setFlashlight();
  if(isMobile())$('mobileControls').classList.add('active');
  window.addEventListener('beforeunload',()=>{cleanupVoice();send({type:'leaveRoom'})});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&gameActive){gameActive=false;toast('تم إيقاف اللعب مؤقتاً عند مغادرة الصفحة')}});
}
function startGameV2(networked){
  if(!renderer){toast('محرك الرسوميات لم يجهز');return}
  localMode=!networked;gameActive=true;spectating=false;selectedTool='flashlight';localCollected.clear();objectiveItems=0;doorOpened=false;sanity=100;stamina=100;flashlightOn=true;
  buildEnvironment(selectedStage,true);buildPlayer();camera.position.set(0,1.65,5.2);yaw=0;pitch=0;gameClock=CHAPTERS[selectedStage-1].time;lastStep=0;lastKnock=performance.now()/1000;lastScare=0;fxShake=0;
  $('hudStage').textContent=String(selectedStage).padStart(2,'0')+' / 06';$('hudPlayers').textContent=String(players.length||1).padStart(2,'0')+' / 04';$('objective').textContent=CHAPTERS[selectedStage-1].objective;$('sanityFill').style.width='100%';$('hudSanity').textContent='100%';
  $('wakeOverlay').classList.remove('active');void $('wakeOverlay').offsetWidth;$('wakeOverlay').classList.add('active');
  showScreen(null);$('gameUI').classList.add('active');$('mobileControls').classList.toggle('active',isMobile());if(audioCtx?.state==='suspended')audioCtx.resume();initAudio();sound('wind');
  setTimeout(()=>{if(gameActive){sound('heartbeat');$('objective').textContent=CHAPTERS[selectedStage-1].objective}},800);
  if(networked)send({type:'playerAction',action:{kind:'spawn',character:selectedCharacter}});
}
function finishDoor(){
  if(doorRoot)doorRoot.rotation.y=-Math.PI/2;
  doorOpened=true;
  if(localMode)completeChapter();else send({type:'playerAction',action:{kind:'doorOpened'}});
}
const originalDoInteract=doInteract;
function doInteractOldPatch(){
  if(!gameActive)return;
  const item=nearestCollectible();
  if(item){
    const id=item.userData.id;
    if(localMode){if(localCollected.has(id))return;localCollected.add(id);item.visible=false;objectiveItems=localCollected.size;addXP(20,'جمع رمز تطهير');updateObjective();sound('pickup')}
    else send({type:'collectItem',itemId:id});
    if(objectiveItems>=3){toast('اجتمعت رموز التطهير. افحص الباب.');sound('door')}
    return;
  }
  const doorDistance=camera.position.distanceTo(new THREE.Vector3(-3.2,1,-5.8));
  if(doorDistance<3.7&&objectiveItems>=3){if(localMode)finishDoor();else send({type:'openDoor'});return}
  toast(objectiveItems<3?'تحتاج إلى جمع الرموز الثلاثة أولاً':'اقترب من الباب للتفاعل');
}
function syncRemotePlayersV2(){
  const current=room?.players||[];
  for(const p of current){if(p.id!==selfId&&p.position)updateRemotePlayer(p)}
  const known=new Set(current.map(p=>p.id));for(const id of remoteRoots.keys())if(!known.has(id))removeRemotePlayer(id);
  if(voiceEnabled)startPeerConnections().catch(()=>{});
}
function updateRemotePlayerV2(p){
  if(!p||p.id===selfId||!scene)return;
  let root=remoteRoots.get(p.id);
  if(!root){root=new THREE.Group();scene.add(root);makeOperative(root,clamp(Number(p.character)||0,0,3),.98);remoteRoots.set(p.id,root)}
  root.position.set(clamp(Number(p.position?.x)||0,-5.4,5.4),0,clamp(Number(p.position?.z)||0,-11.3,11.4));root.rotation.y=Number(p.position?.yaw)||0;
}
function removeRemotePlayerV2(id){const root=remoteRoots.get(id);if(root){scene.remove(root);remoteRoots.delete(id)}}
function handleRemoteActionV2(m){
  const action=m.action||{};
  if(action.kind==='collect'){const item=worldCollectibles.find(x=>x.userData.id===action.itemId);if(item)item.visible=false;objectiveItems=m.state?.itemsCollected??objectiveItems+1;updateObjective();sound('pickup');addXP(20,'مساهمة الفريق في التطهير')}
  if(action.kind==='doorOpened'){doorOpened=true;if(doorRoot)doorRoot.rotation.y=-Math.PI/2;completeChapter()}
  if(action.kind==='scare'&&m.playerId!==selfId)activateScare();
}
function nearestCollectibleV2(){
  if(!camera)return null;let found=null,score=.35;
  for(const item of worldCollectibles){if(!item.visible)continue;const pos=item.position.clone();pos.project(camera);if(pos.z>1||pos.z< -1)continue;const d=Math.hypot(pos.x,pos.y);if(d<score&&camera.position.distanceTo(item.position)<2.6){score=d;found=item}}
  return found;
}
function doInteractV2(){
  if(!gameActive)return;
  if(selectedTool==='pistol'){shoot();return;}
  const item=nearestCollectible();
  if(item){
    if(localMode){item.visible=false;objectiveItems++;addXP(20,'جمع رمز تطهير');sound('pickup');updateObjective()}
    else send({type:'collectItem',itemId:item.userData.id});
    if(objectiveItems>=3)toast('اجتمعت رموز التطهير. افحص الباب.');
    return;
  }
  const doorPos=new THREE.Vector3(-3.2,1,-5.8);
  if(camera.position.distanceTo(doorPos)<3.5&&objectiveItems>=3){
    if(localMode){if(doorRoot)doorRoot.rotation.y=-Math.PI/2;doorOpened=true;completeChapter()}else send({type:'openDoor'});
    return;
  }
  toast(objectiveItems<3?'تحتاج إلى جمع الرموز الثلاثة أولاً':'اقترب من الباب للتفاعل');
}
function updateVoiceDistanceV2(){
  if(!gameActive)return;
  for(const [id,audio] of audioEls){const p=(room?.players||[]).find(x=>x.id===id);if(!p?.position)continue;const dist=Math.hypot((p.position.x||0)-camera.position.x,(p.position.z||0)-camera.position.z);audio.volume=clamp(1-dist/12,0,1)}
}
function buildEnvironmentV2(chapter,inGame){
  if(!scene)return;
  if(worldGroup)scene.remove(worldGroup);
  worldGroup=new THREE.Group();scene.add(worldGroup);worldCollectibles=[];worldColliders=[];remoteRoots.forEach((r)=>scene.remove(r));remoteRoots.clear();
  const floor=makeMat(chapter===6?0x202a31:0x30251e,.48,.08),wall=makeMat(chapter===6?0x354047:0x48403a,.9),wood=makeMat(0x35241c,.72),dark=makeMat(0x171516,.94),metal=makeMat(0x5d5d57,.34,.75),gold=makeMat(0x97754e,.38,.5);
  addBox(worldGroup,0,-.14,0,13,.28,26,floor);
  addBox(worldGroup,-6.35,1.55,-1,.3,3.1,24,wall);addBox(worldGroup,6.35,1.55,-1,.3,3.1,24,wall);
  addBox(worldGroup,0,3.12,-1,12.8,.25,24,makeMat(0x252322,.96));addBox(worldGroup,0,1.55,-13,12.8,3.1,.3,wall);
  for(let z=-11;z<=9;z+=2){for(const x of [-6.15,6.15])addBox(worldGroup,x,.72,z,.13,1.4,.14,wood)}
  for(let z=-11;z<10;z+=.85)addBox(worldGroup,0,.005,z,12,.016,.025,wood);
  for(let z=-10;z<10;z+=2.3){addBox(worldGroup,-6.18,1.45,z,.07,1.1,1.9,wood);addBox(worldGroup,6.18,1.45,z,.07,1.1,1.9,wood)}
  for(let i=0;i<(chapter===3?4:2);i++){const side=i%2?6.12:-6.12,z=-8+Math.floor(i/2)*5;addBox(worldGroup,side,2,z,.08,1.15,1,gold);addBox(worldGroup,side+(side<0?.055:-.055),2,z,.045,.96,.8,makeMat([0x272125,0x40352d,0x1e2528,0x362024][i],.95))}
  for(let i=0;i<10;i++){const step=addBox(worldGroup,3.55,.12+i*.22,-7+i*.72,2.7,.22,.72,wood);step.rotation.x=-.08}
  const rail=addBox(worldGroup,4.95,1.35,-3.7,.09,2.45,7,metal);rail.rotation.x=-.22;
  const neon=new THREE.PointLight(0xb92431,2.6,9);neon.position.set(5.9,2.1,-3.8);worldGroup.add(neon);addBox(worldGroup,6.12,2,-3.8,.08,.5,.12,makeMat(0xff2d3a,.2));
  const d=new THREE.Group();d.position.set(-3.2,0,-5.8);worldGroup.add(d);doorRoot=d;addBox(d,0,1,0,1.65,2.1,.17,wood);addBox(d,0,.48,-.1,1.2,.62,.03,dark);addBox(d,0,1.55,-.1,1.2,.62,.03,dark);addBox(d,.65,1,.1,.07,.13,.07,gold);
  addBox(worldGroup,-4.85,.75,-2.6,1.3,.13,.7,wood);addBox(worldGroup,-4.85,1.25,-2.6,.08,.85,.08,metal);addBox(worldGroup,4.9,.72,2.5,1.1,1.35,.9,wood);addWorldCollider(-4.85,-2.6,.78,.46,'side-table');addWorldCollider(4.9,2.5,.7,.62,'display-cabinet');addWorldCollider(-3.2,-5.8,.9,.18,'main-door');
  if(chapter===2){
  const cabinetMat=makeMat(0x4b3023,.55),counterTop=new THREE.MeshPhysicalMaterial({color:0x67645e,roughness:.25,metalness:.28,clearcoat:.55}),steel=new THREE.MeshPhysicalMaterial({color:0x8b9291,roughness:.22,metalness:.82});
  for(let i=0;i<3;i++){
    const z=-3.7-i*2.05;
    addBox(worldGroup,-5.05,.48,z,.95,.92,1.75,cabinetMat);
    addBox(worldGroup,-5.05,.99,z,.98,.13,1.82,counterTop);
    addBox(worldGroup,-5.05,1.45,z,.82,.78,.08,wood);
    addBox(worldGroup,-5.05,1.45,z-.72,.82,.78,.08,wood);
    addWorldCollider(-5.05,z,.58,.92,'kitchen-cabinet');
  }
  const sink=new THREE.Mesh(new THREE.BoxGeometry(.64,.06,.82),steel);sink.position.set(-5.02,1.08,-5.75);worldGroup.add(sink);
  const faucet=new THREE.Mesh(new THREE.TorusGeometry(.12,.025,8,18,Math.PI),steel);faucet.position.set(-5.02,1.2,-5.75);faucet.rotation.z=Math.PI/2;worldGroup.add(faucet);
  addBox(worldGroup,-4.95,1.68,-9.2,.95,.52,.08,metal);
  addBox(worldGroup,-4.95,1.35,-9.2,.86,.55,.1,dark);
  for(let i=0;i<4;i++){const burner=new THREE.Mesh(new THREE.TorusGeometry(.13,.025,8,18),metal);burner.rotation.x=Math.PI/2;burner.position.set(-5.05+(i%2)*.32,1.08,-9.45+Math.floor(i/2)*.42);worldGroup.add(burner)}
  addBox(worldGroup,4.82,1.25,-8.7,1.15,2.5,.92,makeMat(0x687174,.32,.42));
  addBox(worldGroup,4.82,1.25,-8.21,1.08,2.25,.05,steel);
  addBox(worldGroup,4.82,1.75,-8.16,.72,.08,.045,metal);
  addWorldCollider(4.82,-8.7,.68,.56,'fridge');
  addBox(worldGroup,0,.86,-6.1,1.5,.12,2.25,wood);
  for(let z=-6.8;z<=-5.3;z+=.45){const hook=addBox(worldGroup,-.4,2.15,z,.03,.42,.03,metal);hook.rotation.x=.2}
  for(let i=0;i<3;i++){const bowl=new THREE.Mesh(new THREE.SphereGeometry(.19,14,8,0,Math.PI*2,0,Math.PI/2),steel);bowl.position.set(-.35+i*.35,.96,-6.6);worldGroup.add(bowl)}
  addWorldCollider(0,-6.1,.85,1.2,'prep-table');
  const warm=new THREE.PointLight(0xe6a45e,2.3,8);warm.position.set(-2.4,2.65,-6.6);worldGroup.add(warm);
  const cold=new THREE.PointLight(0x9ab3c1,.7,7);cold.position.set(4.5,2.2,-8.4);worldGroup.add(cold);
}
  if(chapter===4){for(let i=0;i<7;i++)addBox(worldGroup,0,.2+i*.2,-9+i*.35,2.5,.2,.35,wood)}
  if(chapter===5){
  const machine=new THREE.MeshPhysicalMaterial({color:0x5b6868,roughness:.28,metalness:.58,clearcoat:.5});
  const glass=new THREE.MeshPhysicalMaterial({color:0x182327,roughness:.12,metalness:.45,clearcoat:1,transparent:true,opacity:.86});
  for(const side of [-1,1])for(let i=0;i<3;i++){
    const x=side*4.72,z=-8.2+i*3.5;
    addBox(worldGroup,x,.92,z,.98,1.82,1.45,machine);
    const faceX=x-side*.51;
    const ring=new THREE.Mesh(new THREE.TorusGeometry(.38,.075,12,36),metal);ring.rotation.y=Math.PI/2;ring.position.set(faceX,.84,z);worldGroup.add(ring);
    const windowMesh=new THREE.Mesh(new THREE.CircleGeometry(.31,28),glass);windowMesh.rotation.y=Math.PI/2;windowMesh.position.set(faceX-side*.008,.84,z);worldGroup.add(windowMesh);
    for(let k=0;k<3;k++){const knob=new THREE.Mesh(new THREE.CylinderGeometry(.045,.045,.05,12),gold);knob.rotation.z=Math.PI/2;knob.position.set(faceX,.1+1.48+k*.13,z-.42);worldGroup.add(knob)}
    addWorldCollider(x,z,.68,.82,'washer');
  }
  for(let i=0;i<5;i++){
    const p=addBox(worldGroup,-5.6,2.65,-10+i*4,.12,.12,3.7,metal);p.rotation.x=.02;
    const joint=new THREE.Mesh(new THREE.TorusGeometry(.13,.035,8,16),metal);joint.rotation.y=Math.PI/2;joint.position.set(-5.6,2.65,-8+i*4);worldGroup.add(joint);
  }
  for(let i=0;i<4;i++){const p=addBox(worldGroup,5.6,2.55,-9+i*4,.12,.12,3.6,metal);p.rotation.z=.01}
  addBox(worldGroup,0,2.83,-10,10,.12,.18,metal);
  for(let i=0;i<5;i++){
    const puddle=new THREE.Mesh(new THREE.CircleGeometry(.55+i*.1,32),new THREE.MeshPhysicalMaterial({color:0x34474d,roughness:.08,metalness:.2,transparent:true,opacity:.4,clearcoat:1}));
    puddle.rotation.x=-Math.PI/2;puddle.position.set(-3.5+i*1.7,.012,-1.5-(i%2)*3);puddle.scale.set(1.4,.42,1);worldGroup.add(puddle);
  }
  const warning=new THREE.PointLight(0xc52c39,2.8,8);warning.position.set(0,2.4,-9);worldGroup.add(warning);
  const blueLamp=new THREE.PointLight(0x8baebb,.75,7);blueLamp.position.set(0,2.6,-2);worldGroup.add(blueLamp);
  worldGroup.userData.flicker=warning;
}
  if(chapter===6){const rainMat=new THREE.LineBasicMaterial({color:0x92aabd,transparent:true,opacity:.38}),pts=[];for(let i=0;i<300;i++){let x=(Math.random()-.5)*24,y=Math.random()*9,z=(Math.random()-.5)*26;pts.push(new THREE.Vector3(x,y,z),new THREE.Vector3(x-.07,y-.55,z))}worldGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts),rainMat))}
  scene.fog=new THREE.FogExp2(chapter===6?0x24313a:chapter===5?0x283337:0x151a20,chapter===5?.075:chapter===6?.052:.035);
  for(let i=0;i<3;i++){const x=-3.8+i*3.8,z=-3.3+(i%2)*2.4,item=new THREE.Mesh(new THREE.OctahedronGeometry(.19,0),new THREE.MeshStandardMaterial({color:0xd1a86c,emissive:0x6b3118,emissiveIntensity:.85,metalness:.7,roughness:.25}));item.position.set(x,.9,z);item.userData.id='seal-'+i;worldGroup.add(item);worldCollectibles.push(item)}
  const amber=new THREE.PointLight(0xdba96b,2.2,9);amber.position.set(-2.6,2.6,-7);worldGroup.add(amber);const moon=new THREE.PointLight(0x8eaec3,.9,14);moon.position.set(0,2.4,-11);worldGroup.add(moon);
  ghostRoot=makeGhost();ghostRoot.position.set(0,1,-8.6);ghostRoot.visible=inGame;worldGroup.add(ghostRoot);
}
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
