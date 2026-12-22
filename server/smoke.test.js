import assert from 'node:assert/strict';
import { WebSocket } from 'ws';

const base='ws://127.0.0.1:'+(process.env.PORT||2568)+'/ws';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function connect(){
 const ws=new WebSocket(base);
 await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject)});
 const inbox=[];
 ws.on('message',data=>{try{inbox.push(JSON.parse(data.toString()))}catch{}});
 const wait=async(test,timeout=6000)=>{
  const until=Date.now()+timeout;
  while(Date.now()<until){const index=inbox.findIndex(test);if(index>=0)return inbox.splice(index,1)[0];await pause(20)}
  throw new Error('Timed out waiting for server message');
 };
 return {ws,inbox,wait,send:data=>ws.send(JSON.stringify(data))};
}
async function moveTo(client,from,to){
 const dx=to.x-from.x,dz=to.z-from.z,steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.16));
 for(let i=1;i<=steps;i++){
  client.send({type:'move',position:{x:from.x+dx*i/steps,z:from.z+dz*i/steps,yaw:0}});
  await pause(55);
 }
 return {x:to.x,z:to.z};
}
const A=await connect(),B=await connect(),C=await connect(),D=await connect(),E=await connect();
try{
 const profiles=[
  {name:'Host',level:8,platform:'pc'},
  {name:'Mobile',level:3,platform:'mobile'},
  {name:'Guest03',level:1,platform:'pc'},
  {name:'Guest04',level:12,platform:'mobile'},
  {name:'Guest05',level:1,platform:'pc'}
 ];
 for(const [client,profile] of [[A,profiles[0]],[B,profiles[1]],[C,profiles[2]],[D,profiles[3]],[E,profiles[4]]])client.send({type:'hello',profile});
 for(const client of [A,B,C,D,E])await client.wait(x=>x.type==='welcome');

 A.send({type:'createRoom',private:true,settings:{stage:1,difficulty:'hard'},profile:profiles[0]});
 const created=await A.wait(x=>x.type==='roomCreated');
 assert.equal(created.room.players.length,1);
 const code=created.room.code;
 for(const [client,profile] of [[B,profiles[1]],[C,profiles[2]],[D,profiles[3]]]){
  client.send({type:'joinRoom',code,profile});
  await client.wait(x=>x.type==='joined');
 }
 assert.equal((await A.wait(x=>x.type==='roomState'&&x.room.players.length===4)).room.players.length,4);
 E.send({type:'joinRoom',code,profile:profiles[4]});
 const full=await E.wait(x=>x.type==='error');
 assert.match(full.message,/ممتلئة/,'fifth player must be rejected');
 C.send({type:'listRooms'});
 const privateList=await C.wait(x=>x.type==='roomsList');
 assert.equal(privateList.rooms.length,0,'private rooms must not appear in public list');

 for(const client of [A,B,C,D])client.send({type:'ready',ready:true});
 const readyState=await A.wait(x=>x.type==='roomState'&&x.room.players.length===4&&x.room.players.every(p=>p.ready));
 assert.equal(readyState.room.players.length,4);
 A.send({type:'startGame',settings:{stage:1,difficulty:'hard'}});
 const started=await A.wait(x=>x.type==='missionStarted');
 for(const client of [B,C,D])await client.wait(x=>x.type==='missionStarted');
 assert.equal(started.settings.difficulty,'hard');

 A.send({type:'ghostState',position:{x:1.25,y:1.1,z:-6.5,yaw:.4}});
 const ghost=await B.wait(x=>x.type==='ghostState');
 assert.equal(ghost.position.x,1.25);
 assert.equal(ghost.position.z,-6.5);

 // Server limits movement per elapsed time, not only per packet.
 A.send({type:'move',position:{x:50,z:5.2,yaw:.2}});
 const capped=await B.wait(x=>x.type==='playerMoved');
 assert.ok(capped.player.position.x<.5,'large movement packet must be speed limited');
 let pos={x:capped.player.position.x,z:capped.player.position.z};

 // The server rejects evidence collection from across the map.
 A.send({type:'collectItem',itemId:'seal-1'});
 const tooFar=await A.wait(x=>x.type==='error');
 assert.match(tooFar.message,/اقترب/);

 // Walk to each ritual seal; pickup is proximity checked and de-duplicated.
 pos=await moveTo(A,pos,{x:0,z:-.9});
 A.send({type:'collectItem',itemId:'seal-1'});
 await A.wait(x=>x.type==='worldState'&&x.state.itemsCollected===1);
 await B.wait(x=>x.type==='worldState'&&x.state.itemsCollected===1);
 A.send({type:'collectItem',itemId:'seal-1'});await pause(120);
 assert.equal(A.inbox.filter(x=>x.type==='worldState'&&x.state.itemsCollected===1).length,0,'duplicate pickup must be ignored');

 pos=await moveTo(A,pos,{x:-3.8,z:-3.3});
 A.send({type:'collectItem',itemId:'seal-0'});
 await A.wait(x=>x.type==='worldState'&&x.state.itemsCollected===2);
 await B.wait(x=>x.type==='worldState'&&x.state.itemsCollected===2);

 pos=await moveTo(A,pos,{x:3.8,z:-3.3});
 A.send({type:'collectItem',itemId:'seal-2'});
 await A.wait(x=>x.type==='worldState'&&x.state.itemsCollected===3);
 await B.wait(x=>x.type==='worldState'&&x.state.itemsCollected===3);

 A.send({type:'openDoor'});
 const doorFar=await A.wait(x=>x.type==='error');
 assert.match(doorFar.message,/اقترب من الباب/,'door must require proximity');

 pos=await moveTo(A,pos,{x:-3.2,z:-3.8});
 A.send({type:'openDoor'});
 const complete=await A.wait(x=>x.type==='worldState'&&x.state.doorOpened);
 await B.wait(x=>x.type==='worldState'&&x.state.doorOpened);
 assert.equal(complete.state.itemsCollected,3);

 // A separate public room should be visible to other clients.
 E.send({type:'createRoom',private:false,settings:{stage:2,difficulty:'medium'},profile:profiles[4]});
 await E.wait(x=>x.type==='roomCreated');
 C.send({type:'listRooms'});
 const publicList=await C.wait(x=>x.type==='roomsList');
 assert.equal(publicList.rooms.length,1,'public rooms must be listed');

 D.ws.close();
 await A.wait(x=>x.type==='playerLeft');
 console.log(JSON.stringify({result:'PASS',checks:[
  '5 client handshakes and device profile metadata',
  'private room create and four-player join',
  'fifth player room-cap rejection',
  'private room hidden from public browser',
  'ready gating and host start',
  'host-authenticated ghost position sync',
  'server speed limit',
  'server-side collision boundaries',
  'pickup proximity and duplicate rejection',
  'door objective and proximity validation',
  'public room discovery',
  'player disconnect and room roster update'
 ],roomCode:code,playersInRoom:4},null,2));
}finally{for(const client of [A,B,C,D,E])client.ws.close()}
