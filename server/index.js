import http from 'node:http';
import { randomUUID, randomInt } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';

const PORT=Number(process.env.PORT||2567);
const rooms=new Map(), clients=new Map();
const MAX_PLAYERS=4, ROOM_TTL=1000*60*60*6;
const now=()=>Date.now();
const send=(ws,payload)=>{if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(payload))};
const code=()=>{const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let s='';for(let i=0;i<6;i++)s+=chars[randomInt(chars.length)];return s};
const publicPlayer=p=>({id:p.id,name:p.name,level:p.level,xp:p.xp,character:p.character,platform:p.platform,ready:p.ready,host:p.host,position:p.position||null,down:p.down||false});
function snapshot(room,forId){return {code:room.code,private:room.private,hostId:room.hostId,settings:room.settings,players:[...room.players.values()].map(publicPlayer),state:{itemsCollected:room.itemsCollected.size,doorOpened:room.doorOpened},isHost:room.hostId===forId}}
function roomBroadcast(room,payload){for(const p of room.players.values())send(p.ws,payload)}
function publishRoom(room){for(const p of room.players.values())send(p.ws,{type:'roomState',room:snapshot(room,p.id)})}
function detachFromRoom(client){
 const room=client.roomCode?rooms.get(client.roomCode):null;
 if(!room){client.roomCode=null;return}
 room.players.delete(client.id);
 for(const p of room.players.values())send(p.ws,{type:'playerLeft',playerId:client.id});
 if(room.hostId===client.id){const next=room.players.values().next().value;room.hostId=next?.id||null;for(const p of room.players.values())p.host=p.id===room.hostId}
 client.roomCode=null;
 if(room.players.size===0)rooms.delete(room.code);else publishRoom(room);
}
function leave(ws){
 const client=clients.get(ws);if(!client)return;
 detachFromRoom(client);
 clients.delete(ws);
}
function fail(ws,message){send(ws,{type:'error',message})}
function updateProfile(client,profile={}){
 client.name=String(profile.name||'Investigator').replace(/[<>]/g,'').trim().slice(0,18)||'Investigator';
 client.level=Math.max(1,Math.min(999,Number(profile.level)||1));
 client.xp=Math.max(0,Math.min(1e7,Number(profile.xp)||0));
 client.character=Math.max(0,Math.min(3,Number(profile.character)||0));
 client.platform=profile.platform==='mobile'?'mobile':'pc';
}
function enterRoom(ws,room,client){
 if(room.players.size>=MAX_PLAYERS)return fail(ws,'الغرفة ممتلئة (4/4)');
 if(room.players.has(client.id))return;
 room.players.set(client.id,{...client,ready:false,host:room.hostId===client.id,position:{x:0,z:5.2,yaw:0},down:false,lastMoveAt:now()});
 client.roomCode=room.code;
 const joined={type:'joined',playerId:client.id,isHost:room.hostId===client.id,room:snapshot(room,client.id)};
 send(ws,joined);publishRoom(room);
}
function serverBlocked(x,z,room,radius=.28){
 if(x < -5.45+radius || x > 5.45-radius || z < -11.2+radius || z > 11.5-radius)return true;
 const blockers=[{x:-4.85,z:-2.6,hw:.78,hd:.46},{x:4.9,z:2.5,hw:.7,hd:.62}];
 if(!room.doorOpened)blockers.push({x:-3.2,z:-5.8,hw:.9,hd:.18});
 if(room.settings.stage===2){
  for(const z0 of [-3.7,-5.75,-7.8])blockers.push({x:-5.05,z:z0,hw:.58,hd:.92});
  blockers.push({x:4.82,z:-8.7,hw:.68,hd:.56},{x:0,z:-6.1,hw:.85,hd:1.2});
 }
 if(room.settings.stage===5){
  for(const side of [-1,1])for(const z0 of [-8.2,-4.7,-1.2])blockers.push({x:side*4.72,z:z0,hw:.68,hd:.82});
 }
 for(const c of blockers){const px=Math.max(c.x-c.hw,Math.min(x,c.x+c.hw)),pz=Math.max(c.z-c.hd,Math.min(z,c.z+c.hd));if((x-px)*(x-px)+(z-pz)*(z-pz)<radius*radius)return true}
 return false;
}
function safePosition(value,player,room,timestamp=now()){
 const previous=player.position||{x:0,z:5.2,yaw:0},x=Number(value?.x),z=Number(value?.z),yaw=Number(value?.yaw);
 if(!Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(yaw))return previous;
 const elapsed=Math.max(.04,Math.min(.06,(timestamp-(player.lastMoveAt||timestamp))/1000));
 const dx=x-previous.x,dz=z-previous.z,dist=Math.hypot(dx,dz),maxDistance=4.1*elapsed+.12,scale=dist>maxDistance?maxDistance/dist:1;
 let nextX=Math.max(-5.45,Math.min(5.45,previous.x+dx*scale)),nextZ=Math.max(-11.2,Math.min(11.5,previous.z+dz*scale));
 if(serverBlocked(nextX,previous.z,room))nextX=previous.x;
 if(serverBlocked(nextX,nextZ,room))nextZ=previous.z;
 return {x:nextX,z:nextZ,yaw:Math.max(-Math.PI*4,Math.min(Math.PI*4,yaw))};
}
function handle(ws,msg){
 const client=clients.get(ws);if(!client)return;
 if(!msg||typeof msg!=='object')return fail(ws,'طلب غير صالح');
 switch(msg.type){
  case 'hello':
   updateProfile(client,msg.profile);send(ws,{type:'welcome',playerId:client.id});break;
  case 'profile':{
   updateProfile(client,msg.profile);
   const room=rooms.get(client.roomCode);if(room&&room.players.has(client.id)){Object.assign(room.players.get(client.id),client);publishRoom(room)}
   break;
  }
  case 'createRoom':{
   if(client.roomCode)detachFromRoom(client);
   let roomCode;do{roomCode=code()}while(rooms.has(roomCode));
   const room={code:roomCode,private:!!msg.private,hostId:client.id,createdAt:now(),settings:{stage:Math.max(1,Math.min(6,Number(msg.settings?.stage)||1)),difficulty:['easy','medium','hard'].includes(msg.settings?.difficulty)?msg.settings.difficulty:'medium'},players:new Map(),itemsCollected:new Set(),doorOpened:false,started:false};
   rooms.set(room.code,room);enterRoom(ws,room,client);
   send(ws,{type:'roomCreated',playerId:client.id,isHost:true,room:snapshot(room,client.id)});
   break;
  }
  case 'joinRoom':{
   if(client.roomCode)detachFromRoom(client);
   const code=String(msg.code||'').trim().toUpperCase(),room=rooms.get(code);
   if(!room)return fail(ws,'لم يتم العثور على الغرفة');
   if(room.started)return fail(ws,'المهمة بدأت بالفعل');
   enterRoom(ws,room,client);break;
  }
  case 'listRooms':{
   const list=[...rooms.values()].filter(r=>!r.private&&!r.started&&r.players.size<MAX_PLAYERS).map(r=>({code:r.code,count:r.players.size,hostName:r.players.get(r.hostId)?.name||'محقق',stageName:'Chapter '+String(r.settings.stage).padStart(2,'0')}));
   send(ws,{type:'roomsList',rooms:list.slice(0,30)});break;
  }
  case 'ready':{
   const room=rooms.get(client.roomCode),p=room?.players.get(client.id);if(!p)return;
   p.ready=!!msg.ready;publishRoom(room);break;
  }
  case 'character':{
   const room=rooms.get(client.roomCode),p=room?.players.get(client.id);if(!p)return;
   p.character=Math.max(0,Math.min(3,Number(msg.character)||0));publishRoom(room);break;
  }
  case 'settings':{
   const room=rooms.get(client.roomCode);if(!room||room.hostId!==client.id)return fail(ws,'المضيف وحده يغير إعدادات الغرفة');
   const stage=Math.max(1,Math.min(6,Number(msg.settings?.stage)||room.settings.stage));
   const difficulty=['easy','medium','hard'].includes(msg.settings?.difficulty)?msg.settings.difficulty:room.settings.difficulty;
   room.settings={stage,difficulty};publishRoom(room);break;
  }
  case 'startGame':{
   const room=rooms.get(client.roomCode);if(!room||room.hostId!==client.id)return fail(ws,'المضيف وحده يبدأ المهمة');
   if(room.players.size<1)return fail(ws,'لا يوجد لاعبون');
   if([...room.players.values()].some(p=>!p.ready))return fail(ws,'يجب أن يضغط جميع اللاعبين على جاهز أولاً');
   room.started=true;room.itemsCollected.clear();room.doorOpened=false;room.ghostPosition={x:0,y:1,z:-8.6,yaw:0};
   roomBroadcast(room,{type:'missionStarted',settings:room.settings,room:snapshot(room,client.id)});
   roomBroadcast(room,{type:'worldState',state:{itemsCollected:0,doorOpened:false}});break;
  }
  case 'ghostState':{
   const room=rooms.get(client.roomCode);if(!room||room.hostId!==client.id||!room.started)return;
   const pos=msg.position||{};const x=Number(pos.x),y=Number(pos.y),z=Number(pos.z),yaw=Number(pos.yaw);
   if(![x,y,z,yaw].every(Number.isFinite))return;
   room.ghostPosition={x:Math.max(-5.5,Math.min(5.5,x)),y:Math.max(.5,Math.min(2.5,y)),z:Math.max(-12,Math.min(12,z)),yaw:Math.max(-12.57,Math.min(12.57,yaw))};
   roomBroadcast(room,{type:'ghostState',position:room.ghostPosition});break;
  }
  case 'move':{
   const room=rooms.get(client.roomCode),p=room?.players.get(client.id);if(!p||!room.started)return;
   p.position=safePosition(msg.position,p,room,now());p.lastMoveAt=now();send(ws,{type:'moveAck',position:p.position});
   for(const other of room.players.values())if(other.id!==p.id)send(other.ws,{type:'playerMoved',player:publicPlayer(p)});
   break;
  }
  case 'collectItem':{
   const room=rooms.get(client.roomCode),p=room?.players.get(client.id);if(!room||!p||!room.started||room.doorOpened)return;
   const id=String(msg.itemId||'');if(!/^seal-[0-2]$/.test(id))return fail(ws,'عنصر غير معروف');
   const itemPositions={'seal-0':{x:-3.8,z:-3.3},'seal-1':{x:0,z:-.9},'seal-2':{x:3.8,z:-3.3}};
   const itemPos=itemPositions[id];if(Math.hypot(p.position.x-itemPos.x,p.position.z-itemPos.z)>2.8)return fail(ws,'اقترب من الرمز لجمعه');
   if(room.itemsCollected.has(id))return;
   room.itemsCollected.add(id);
   roomBroadcast(room,{type:'playerAction',playerId:client.id,playerName:p.name,action:{kind:'collect',itemId:id},state:{itemsCollected:room.itemsCollected.size,doorOpened:room.doorOpened}});
   roomBroadcast(room,{type:'worldState',state:{itemsCollected:room.itemsCollected.size,doorOpened:room.doorOpened}});
   break;
  }
  case 'openDoor':{
   const room=rooms.get(client.roomCode),p=room?.players.get(client.id);if(!room||!p||!room.started)return;
   if(room.itemsCollected.size<3)return fail(ws,'يجب جمع رموز التطهير الثلاثة');
   if(Math.hypot(p.position.x+3.2,p.position.z+5.8)>4.1)return fail(ws,'اقترب من الباب الرئيسي لفتحه');
   if(room.doorOpened)return;
   room.doorOpened=true;roomBroadcast(room,{type:'playerAction',playerId:client.id,action:{kind:'doorOpened'},state:{itemsCollected:3,doorOpened:true}});
   roomBroadcast(room,{type:'worldState',state:{itemsCollected:3,doorOpened:true}});break;
  }
  case 'playerAction':{
   const room=rooms.get(client.roomCode);if(!room)return;
   const kind=String(msg.action?.kind||'');
   if(!['scare','spawn','down','revive','spectate'].includes(kind))return;
   roomBroadcast(room,{type:'playerAction',playerId:client.id,action:{kind,character:client.character}});break;
  }
  case 'signal':{
   const room=rooms.get(client.roomCode);if(!room)return;
   const to=String(msg.to||''),target=room.players.get(to);if(!target||!msg.data)return;
   send(target.ws,{type:'signal',from:client.id,data:msg.data});break;
  }
  case 'chapterComplete':{
   const room=rooms.get(client.roomCode);if(!room)return;
   roomBroadcast(room,{type:'chapterReport',playerId:client.id,stage:Math.max(1,Math.min(6,Number(msg.stage)||1))});break;
  }
  case 'ping':send(ws,{type:'pong',at:now()});break;
  case 'leaveRoom':leave(ws);break;
  default:fail(ws,'نوع الطلب غير مدعوم');
 }
}
const server=http.createServer((req,res)=>{
 if(req.url==='/health'){res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify({ok:true,service:'the-black-night-server',rooms:rooms.size,uptime:Math.round(process.uptime())}));return}
 if(req.url==='/'){res.writeHead(200,{'content-type':'text/plain'});res.end('The Black Night multiplayer service');return}
 res.writeHead(404);res.end('Not found');
});
const wss=new WebSocketServer({server,path:'/ws',maxPayload:16*1024});
wss.on('connection',(ws)=>{
 const client={id:randomUUID(),ws,name:'Investigator',level:1,xp:0,character:0,platform:'pc',roomCode:null,lastSeen:now()};
 clients.set(ws,client);ws.isAlive=true;
 ws.on('pong',()=>{ws.isAlive=true;client.lastSeen=now()});
 ws.on('message',raw=>{try{handle(ws,JSON.parse(raw.toString()))}catch(error){console.error('message error',error);fail(ws,'تعذر معالجة الطلب')}});
 ws.on('close',()=>leave(ws));ws.on('error',()=>leave(ws));
});
const heartbeat=setInterval(()=>{for(const ws of wss.clients){if(ws.isAlive===false){ws.terminate();continue}ws.isAlive=false;ws.ping()}for(const [code,room] of rooms)if(now()-room.createdAt>ROOM_TTL&&room.players.size===0)rooms.delete(code)},25_000);
server.listen(PORT,'0.0.0.0',()=>console.log('The Black Night server listening on '+PORT));
process.on('SIGTERM',()=>{clearInterval(heartbeat);for(const ws of wss.clients)ws.close(1001,'server shutdown');server.close(()=>process.exit(0))});
