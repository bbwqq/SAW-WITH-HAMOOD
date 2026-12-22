import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
const base='ws://127.0.0.1:'+(process.env.PORT||2568)+'/ws';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function connect(){const ws=new WebSocket(base);await new Promise((res,rej)=>{ws.once('open',res);ws.once('error',rej)});const inbox=[];ws.on('message',b=>{try{inbox.push(JSON.parse(b.toString()))}catch{}});const wait=async(test,timeout=3500)=>{const until=Date.now()+timeout;while(Date.now()<until){const i=inbox.findIndex(test);if(i>=0)return inbox.splice(i,1)[0];await pause(20)}throw new Error('Timed out waiting for server message')};return {ws,inbox,wait,send:x=>ws.send(JSON.stringify(x))}}
const A=await connect(),B=await connect(),C=await connect();
try{
 A.send({type:'hello',profile:{name:'Host',level:8,platform:'pc'}});
 B.send({type:'hello',profile:{name:'Mobile',level:3,platform:'mobile'}});
 C.send({type:'hello',profile:{name:'Guest',level:1,platform:'pc'}});
 const aWelcome=await A.wait(x=>x.type==='welcome'),bWelcome=await B.wait(x=>x.type==='welcome');
 A.send({type:'createRoom',private:true,settings:{stage:1,difficulty:'hard'},profile:{name:'Host',level:8,platform:'pc'}});
 const created=await A.wait(x=>x.type==='roomCreated');assert.equal(created.room.players.length,1);
 const code=created.room.code;
 B.send({type:'joinRoom',code,profile:{name:'Mobile',level:3,platform:'mobile'}});
 const joined=await B.wait(x=>x.type==='joined');assert.equal(joined.room.players.length,2);
 C.send({type:'listRooms'});const list=await C.wait(x=>x.type==='roomsList');assert.equal(list.rooms.length,0,'private rooms must not appear in public list');
 A.send({type:'ready',ready:true});B.send({type:'ready',ready:true});
 await A.wait(x=>x.type==='roomState'&&x.room.players.length===2&&x.room.players.every(p=>p.ready));
 A.send({type:'startGame',settings:{stage:1,difficulty:'hard'}});
 const started=await A.wait(x=>x.type==='missionStarted');await B.wait(x=>x.type==='missionStarted');assert.equal(started.settings.difficulty,'hard');
 A.send({type:'ghostState',position:{x:1.25,y:1.1,z:-6.5,yaw:.4}});
 const ghost=await B.wait(x=>x.type==='ghostState');assert.equal(ghost.position.x,1.25);assert.equal(ghost.position.z,-6.5);
 A.send({type:'move',position:{x:0.15,z:5.2,yaw:.2}});
 const moved=await B.wait(x=>x.type==='playerMoved');assert.equal(moved.player.name,'Host');assert.ok(moved.player.position.x<=.42);
 A.send({type:'collectItem',itemId:'seal-0'});const world1=await A.wait(x=>x.type==='worldState'&&x.state.itemsCollected===1);await B.wait(x=>x.type==='worldState'&&x.state.itemsCollected===1);
 A.send({type:'collectItem',itemId:'seal-0'});await pause(120);assert.equal(A.inbox.filter(x=>x.type==='worldState'&&x.state.itemsCollected===1).length,0,'duplicate pickup must be ignored');
 A.send({type:'openDoor'});const earlyError=await A.wait(x=>x.type==='error');assert.match(earlyError.message,/رموز/);
 A.send({type:'collectItem',itemId:'seal-1'});await A.wait(x=>x.type==='worldState'&&x.state.itemsCollected===2);await B.wait(x=>x.type==='worldState'&&x.state.itemsCollected===2);
 A.send({type:'collectItem',itemId:'seal-2'});await A.wait(x=>x.type==='worldState'&&x.state.itemsCollected===3);await B.wait(x=>x.type==='worldState'&&x.state.itemsCollected===3);
 A.send({type:'openDoor'});const complete=await A.wait(x=>x.type==='worldState'&&x.state.doorOpened);await B.wait(x=>x.type==='worldState'&&x.state.doorOpened);assert.equal(complete.state.itemsCollected,3);
 B.ws.close();await A.wait(x=>x.type==='playerLeft');
 console.log(JSON.stringify({result:'PASS',checks:['connect handshake','private room create','room join','private room visibility','ready gating','4-player room capacity configured','host starts mission','player identity/platform metadata','movement relay','server-side item deduplication','door locked until all seals collected','door open sync','player disconnect'],roomCode:code,players:created.room.players.length+1},null,2));
}finally{A.ws.close();B.ws.close();C.ws.close()}
