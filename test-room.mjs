import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {readFile,readdir} from 'node:fs/promises';
const require=createRequire(import.meta.url),E=require('./client/engine.js'),G=require('./client/room-engine.js');
function start(g){for(let i=0;i<g.players.length;i++)assert(G.action(g,i,{type:'ready'}));assert(G.begin(g,g.countdownUntil))}
test('2–5 players: complete rounds, conservation and private cards',()=>{
 for(let n=2;n<=5;n++)for(let k=0;k<35;k++){
  const g=G.create(Array.from({length:n},(_,i)=>'P'+i));start(g);
  for(let move=0;move<2000&&g.phase==='play';move++){
   const i=g.turn===-1?g.players.findIndex((p,i)=>G.options(g,i).length):g.turn,p=g.players[i],v=G.view(g,i);assert(!v.players.some(p=>'hand'in p||'down'in p));assert.deepEqual(v.hand,p.hand);
   if(v.canBlind)assert(G.action(g,i,{type:'blind',index:0}));else if(v.options.length)assert(G.action(g,i,{type:'play',ids:v.options[0]}));else if(v.canFailUp)assert(G.action(g,i,{type:'failedUp',id:p.up[0].id}));else assert(G.action(g,i,{type:'pickup'}));
   const all=[...g.stock,...g.pile,...g.burned,...g.players.flatMap(p=>[...p.hand,...p.up,...p.down])];assert.equal(all.length,52);assert.equal(new Set(all.map(c=>c.id)).size,52);
   if(g.phase==='play')assert(!g.finished.includes(g.turn))
  }
  assert.equal(g.phase,'done')
 }
});
test('jump-in, reset, invisible, seven, burn and next active player',()=>{
 const c=(r,s='♠')=>({id:r+s,r,s});const g=G.create(['a','b','c']);start(g);g.openingRank=null;
 g.stock=[];g.pile=[c(7),c(7,'♥'),c(7,'♣')];g.players[2].hand=[c(7,'♦'),c(10),c(2),c(3)];g.turn=0;
 assert(G.action(g,2,{type:'play',ids:['7♦']}));assert.equal(g.pile.length,0);assert.equal(g.turn,2);
 assert(G.action(g,2,{type:'play',ids:['10♠']}));assert.equal(g.turn,2);
 g.pile=[c(12)];assert(G.action(g,2,{type:'play',ids:['3♠']}));assert.equal(E.effective(g.pile),12);
 g.turn=2;assert(G.action(g,2,{type:'play',ids:['2♠']}));assert.equal(E.effective(g.pile),2);
});
test('room API: create, join, access isolation, private relay, capacity, lock, close',async()=>{
 const db=new DatabaseSync(':memory:');for(const f of (await readdir('drizzle')).filter(f=>f.endsWith('.sql')).sort())db.exec(await readFile('drizzle/'+f,'utf8'));
 const wrap=(s,args=[])=>({bind:(...a)=>wrap(s,a),run:async()=>({meta:{changes:Number(db.prepare(s).run(...args).changes)}}),first:async()=>db.prepare(s).get(...args)||null,all:async()=>({results:db.prepare(s).all(...args)})});
 const env={DB:{prepare:s=>wrap(s),batch:async list=>Promise.all(list.map(s=>s.run()))}};
 const source=await readFile('dist/server/index.js','utf8'),worker=(await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default;
 async function req(op,b){const r=await worker.fetch(new Request('https://example.test/api/'+op,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)}),env);return [r.status,await r.json()]}
 let [status,h]=await req('create',{name:'Host'});assert.equal(status,200);assert.equal(h.code.length,6);
 const [j,g]=await req('join',{code:h.code,name:'Guest'});assert.equal(j,200);
 assert.equal((await req('hostpoll',g))[0],404);
 assert.equal((await req('poll',{...g,token:'intruder'}))[0],403);
 assert.equal((await req('offer',{...h,id:g.token,offer:'offer'}))[0],200);
 assert.equal((await req('poll',g))[1].offer,'offer');
 assert.equal((await req('answer',{...g,answer:'answer'}))[0],200);
 assert.equal((await req('hostpoll',h))[1].seats[0].answer,'answer');
 assert.equal((await req('command',{...g,command:'move'}))[0],200);
 assert.equal((await req('hostpoll',h))[1].seats[0].command,'move');
 assert.equal((await req('publish',{...h,states:[{id:g.token,snapshot:'private'}]}))[0],200);
 assert.equal((await req('poll',g))[1].snapshot,'private');
 let [,other]=await req('join',{code:h.code,name:'Other'});assert.equal((await req('poll',other))[1].snapshot,null);
 assert.equal((await req('command',{...other,command:'early'}))[0],200);
 assert.equal((await req('command',{...h,command:'host-second'}))[0],200);
 assert.equal((await req('command',{...g,command:'guest-third'}))[0],200);
 const order=(await req('hostpoll',h))[1];assert(order.seats.find(x=>x.id===other.token).command_order<order.host_command_order);assert(order.host_command_order<order.seats.find(x=>x.id===g.token).command_order);
 for(let k=0;k<2;k++)assert.equal((await req('join',{code:h.code,name:'Friend'}))[0],200);
 assert.equal((await req('join',{code:h.code,name:'Extra'}))[0],409);
 assert.equal((await req('lock',h))[0],200);assert.equal((await req('join',{code:h.code,name:'Late'}))[0],409);
 const resume=await req('resume',g);assert.equal(resume[0],200);assert.equal(resume[1].name,'Guest');assert.equal(resume[1].locked,true);assert.equal(resume[1].host,false);
 assert.equal((await req('resume',{...g,token:'intruder'}))[0],403);
 const restored=(await req('poll',g))[1];assert.equal(restored.snapshot,'private');assert.equal(restored.offer,null);
 const hostRestored=await req('resume',h);assert.equal(hostRestored[0],200);assert.equal(hostRestored[1].host,true);assert.equal(hostRestored[1].locked,true);
 const resumedSeat=(await req('hostpoll',h))[1].seats.find(x=>x.id===g.token);assert.equal(resumedSeat.answer,null);assert.equal(resumedSeat.command,'guest-third');
 assert.equal((await req('offer',{...h,id:g.token,offer:'new-offer'}))[0],200);
 assert.equal((await req('answer',{...g,offer:'old-offer',answer:'stale-answer'}))[0],409);
 assert.equal((await req('answer',{...g,offer:'new-offer',answer:'fresh-answer'}))[0],200);
 assert.equal((await req('hostpoll',h))[1].seats.find(x=>x.id===g.token).answer,'fresh-answer');
 assert.equal((await req('close',h))[0],200);assert.equal((await req('poll',g))[0],404);
});
test('pickup restriction applies to all room players and burn cards are public',()=>{
 const c=(r,s='♠')=>({id:r+s,r,s});let g=G.create(['a','b','c']);start(g);g.openingRank=null;g.turn=0;g.stock=[];
 for(const r of [2,3,10,12,13]){g.pile=[c(12,'♥')];g.players[0].hand=[c(r)];assert(!G.view(g,0).canPickup);assert(!G.action(g,0,{type:'pickup'}))}
 g.pile=[c(14)];g.players[0].hand=E.SUITS.map(s=>c(4,s));assert(G.view(g,0).canPickup);assert(!G.action(g,0,{type:'play',ids:g.players[0].hand.map(c=>c.id)}));
 g.pile=[c(3)];assert(!G.view(g,0).canPickup);assert(!G.action(g,0,{type:'pickup'}));assert(G.action(g,0,{type:'play',ids:g.players[0].hand.map(c=>c.id)}));assert.equal(g.burned.length,5);assert.deepEqual(G.view(g,1).burnedCards,g.burned.slice(-2));
 g.pile=[c(12)];g.players[0].hand=[];g.players[0].up=[];g.players[0].down=[c(4)];assert(!G.view(g,0).canPickup);assert(!G.action(g,0,{type:'pickup'}));assert(G.action(g,0,{type:'blind',index:0}));assert.equal(g.players[0].hand.length,2);
 g.turn=1;g.pile=[c(14)];g.players[1].hand=[c(4)];assert(G.view(g,1).canPickup);assert(G.action(g,1,{type:'pickup'}));
});

test('opening race: the first eligible player controls order and swaps determine minimum',()=>{
 const c=(r,s='♠')=>({id:r+s,r,s});let g=G.create(['a','b','c']);
 g.players[0].hand=[c(2),c(6),c(8)];g.players[1].hand=[c(5),c(7),c(13)];g.players[2].hand=[c(5,'♦'),c(3),c(12)];g.players[2].up=[c(4),c(9),c(11)];
 assert(G.action(g,2,{type:'swap',hand:'12♠',up:'4♠'}));start(g);
 assert.equal(g.openingRank,4);assert.equal(g.turn,-1);assert(!G.action(g,0,{type:'play',ids:['2♠']}));assert(!G.action(g,1,{type:'play',ids:['5♠']}));assert(G.action(g,2,{type:'play',ids:['4♠']}));assert.equal(g.turn,0);assert.equal(g.openingRank,null);
 g=G.create(['a','b','c']);g.players[0].hand=[c(4),c(6),c(8)];g.players[1].hand=[c(4,'♥'),c(7),c(13)];g.players[2].hand=[c(4,'♦'),c(3),c(12)];start(g);
 for(let i=0;i<3;i++)assert.equal(G.options(g,i).length,1);
 assert(G.action(g,1,{type:'play',ids:['4♥']}));assert.equal(g.turn,2);assert(!G.action(g,0,{type:'play',ids:['4♠']}));
});

test('failed face-up card joins the hand with the pile, only if no play is legal',()=>{
 const c=(r,s='♠')=>({id:r+s,r,s});const g=G.create(['a','b','c']);start(g);g.openingRank=null;g.turn=0;g.stock=[];g.pile=[c(12)];
 g.players[0].hand=[];g.players[0].up=[c(4),c(5),c(8)];g.players[0].down=[c(11)];
 assert(G.view(g,0).canFailUp);assert(!G.view(g,0).canPickup);assert(!G.action(g,0,{type:'pickup'}));assert(!G.action(g,0,{type:'failedUp',id:'11♠'}));assert(G.action(g,0,{type:'failedUp',id:'5♠'}));assert.deepEqual(g.players[0].hand.map(c=>c.id),['5♠','12♠']);assert.deepEqual(g.players[0].up.map(c=>c.id),['4♠','8♠']);assert.equal(g.players[0].down.length,1);assert.equal(g.turn,1);
 g.players[1].hand=[];g.players[1].up=[c(4),c(2)];g.pile=[c(12,'♥')];assert(!G.view(g,1).canFailUp);assert(!G.action(g,1,{type:'failedUp',id:'4♠'}));
});
test('custom player effects, direction, and rule toggles synchronize in room view',()=>{
 const c=(r,s='♠')=>({id:r+s,r,s});
 let g=G.create(['a','b','c','d'],undefined,{ranks:{2:'normal',5:'burn',8:'reverseGlass',9:'skip',7:'normal',11:'low',10:'normal'},jumpIn:false,lowestOpens:false});
 start(g);assert.equal(g.turn,0);assert.equal(g.openingRank,null);g.stock=[];
 g.pile=[c(14)];g.players[0].hand=[c(2),c(5),c(6)];assert(!G.action(g,0,{type:'play',ids:['2♠']}));assert(G.action(g,0,{type:'play',ids:['5♠']}));assert.equal(g.pile.length,0);assert.equal(g.turn,0);
 g.pile=[c(14)];g.players[0].hand=[c(8),c(9),c(6)];assert(G.action(g,0,{type:'play',ids:['8♠']}));assert.equal(g.turn,3);assert.equal(g.direction,-1);assert.equal(E.effective(g.pile,g.config),14);
 g.pile=[c(4)];g.players[3].hand=[c(9,'♥'),c(6,'♥')];assert(G.action(g,3,{type:'play',ids:['9♥']}));assert.equal(g.turn,1);
 assert.deepEqual(G.view(g,2).config,g.config);assert.equal(G.view(g,2).direction,-1);
 g.turn=0;g.pile=[c(13)];g.players[0].hand=[c(11)];assert(!G.action(g,0,{type:'play',ids:['11♠']}));g.pile=[c(4)];assert(G.action(g,0,{type:'play',ids:['11♠']}));assert.equal(G.view(g,1).constraint,'J or lower');
 g.config=E.normalizeConfig({faceUpPickup:false,forcedPickup:false});g.turn=1;g.pile=[c(14)];g.players[1].hand=[];g.players[1].up=[c(4,'♥')];assert(!G.view(g,1).canFailUp);assert(G.view(g,1).canPickup);assert(G.action(g,1,{type:'pickup'}));assert.equal(g.players[1].up.length,1);
});
test('random custom configurations maintain complete card conservation',()=>{
 for(let k=0;k<70;k++){
 const effects=Object.keys(E.RULES),ranks=Object.fromEntries(E.RANKS.map(r=>[r,k%2?effects[Math.floor(Math.random()*effects.length)]:E.DEFAULT_CONFIG.ranks[r]]));
 const g=G.create(['a','b','c'],undefined,{ranks,lowestOpens:!!(k%3),fourBurn:!!(k%5),jumpIn:!!(k%2),faceUpPickup:!!(k%4),forcedPickup:!!(k%2)});start(g);
 for(let m=0;m<2200&&g.phase==='play';m++){
 const i=g.turn===-1?g.players.findIndex((p,j)=>G.options(g,j).length):g.turn,v=G.view(g,i);
 if(v.canBlind)assert(G.action(g,i,{type:'blind',index:0}));else if(v.options.length)assert(G.action(g,i,{type:'play',ids:v.options[0]}));else if(v.canFailUp)assert(G.action(g,i,{type:'failedUp',id:g.players[i].up[0].id}));else assert(G.action(g,i,{type:'pickup'}));
 const all=[...g.stock,...g.pile,...g.burned,...g.players.flatMap(p=>[...p.hand,...p.up,...p.down])];assert.equal(all.length,52);assert.equal(new Set(all.map(c=>c.id)).size,52);
 }
 assert.equal(g.phase,'done');
 }
});
test('pickup animation events expose only the public picked cards and count',()=>{
 const c=(r,s='♠')=>({id:r+s,r,s});const g=G.create(['a','b','c']);start(g);g.openingRank=null;g.turn=0;g.stock=[];
 g.pile=[c(4,'♥'),c(5,'♦'),c(6,'♥'),c(8,'♥'),c(9,'♦'),c(11,'♦'),c(12,'♥')];g.players[0].hand=[];g.players[0].up=[c(4),c(5)];
 assert(G.action(g,0,{type:'failedUp',id:'5♠'}));const event=G.view(g,1).lastMove;
 assert.equal(event.kind,'pickup');assert.equal(event.player,0);assert.equal(event.count,8);assert.equal(event.cards.length,5);assert.equal(event.extra[0].id,'5♠');
 assert(!('hand'in G.view(g,1).players[0]));
});

test('failed blind cards are private to the player in every room snapshot and activity log',()=>{
 const c=(r,s='♠')=>({id:r+s,r,s});const g=G.create(['a','b','c']);start(g);g.openingRank=null;g.turn=1;g.stock=[];
 g.pile=[c(12,'♥')];g.players[1].hand=[];g.players[1].up=[];g.players[1].down=[c(4),c(8,'♥')];
 const before=G.view(g,1);assert.equal(before.hand.length,0);assert(G.action(g,1,{type:'blind',index:0}));assert.equal(before.hand.length,0);
 const mine=G.view(g,1);assert.equal(mine.lastMove.blindIndex,0);assert.equal(mine.lastMove.extra[0].id,'4♠');assert.equal(mine.lastMove.count,2);assert(mine.hand.some(c=>c.id==='4♠'));
 for(const i of [0,2]){const v=G.view(g,i);assert.deepEqual(v.lastMove.extra,[]);assert.equal(v.lastMove.blindIndex,0);assert.equal(v.lastMove.count,2);assert(!v.last.includes('4♠'));assert(!v.events.at(-1).includes('4♠'));assert(!JSON.stringify(v.lastMove).includes('4♠'))}
 g.turn=2;g.players[2].hand=[];g.players[2].up=[];g.players[2].down=[c(9,'♦'),c(13,'♣')];
 assert(G.action(g,2,{type:'blind',index:0}));for(let i=0;i<3;i++){const v=G.view(g,i);assert.equal(v.lastMove.blindIndex,0);assert.equal(v.lastMove.kind,'play');assert.equal(v.lastMove.cards[0].id,'9♦');assert.equal(v.pile.at(-1).id,'9♦')}
});

test('room losses are authoritative, counted once, and carried across rounds',()=>{
 const c=(r,s='♠')=>({id:r+s,r,s});const g=G.create(['a','b','c']);assert.deepEqual(g.players.map(p=>p.losses),[0,0,0]);start(g);
 g.openingRank=null;g.turn=0;g.stock=[];g.pile=[];g.finished=[2];
 g.players[0].hand=[c(8)];g.players[0].up=[];g.players[0].down=[];
 assert(G.action(g,0,{type:'play',ids:['8♠']}));assert.equal(g.phase,'done');assert.equal(g.loser,1);assert.deepEqual(g.players.map(p=>p.losses),[0,1,0]);
 assert(!G.action(g,0,{type:'play',ids:['8♠']}));assert.deepEqual(G.view(g,2).players.map(p=>p.losses),[0,1,0]);
 const restored=JSON.parse(JSON.stringify(g));const next=G.nextRound(restored);assert.deepEqual(G.view(next,0).players.map(p=>p.losses),[0,1,0]);assert.equal(next.phase,'setup');assert.equal(G.nextRound(next),null);
 start(next);next.openingRank=null;next.turn=0;next.stock=[];next.pile=[];next.finished=[2];next.players[0].hand=[c(8)];next.players[0].up=[];next.players[0].down=[];
 assert(G.action(next,0,{type:'play',ids:['8♠']}));assert.equal(next.players[1].losses,2);assert.equal(g.players[1].losses,1);
 assert.deepEqual(G.create(['a','b']).players.map(p=>p.losses),[0,0]);
});

test('three-second readiness lock rejects premature and delayed opening commands',()=>{
 const c=(r,s='♠')=>({id:r+s,r,s});const g=G.create(['a','b','c']);g.players[0].hand=[c(4),c(8),c(11)];g.players[1].hand=[c(4,'♥'),c(9),c(12)];g.players[2].hand=[c(5),c(6),c(13)];
 assert(G.action(g,0,{type:'ready'}));assert(G.action(g,1,{type:'ready'}));assert.equal(g.phase,'setup');
 const early={action:{type:'play',ids:['4♥']},rev:g.rev,opening:false,playToken:null};
 assert(!G.remoteAction(g,1,early));const t=Date.now();assert(G.action(g,2,{type:'ready'}));assert.equal(g.phase,'countdown');assert(g.countdownUntil>=t+3000);
 assert.equal(G.view(g,1).playToken,null);assert.equal(G.view(g,1).options.length,0);assert(!G.remoteAction(g,1,early));assert(!G.action(g,1,early.action));assert(!G.begin(g,g.countdownUntil-1));
 const restore=JSON.parse(JSON.stringify(g));assert(G.begin(restore,restore.countdownUntil));assert.equal(restore.phase,'play');assert.equal(restore.openingRank,4);
 assert(!G.remoteAction(restore,1,early));assert(!G.remoteAction(restore,1,{...early,rev:restore.rev,opening:true}));
 const actual={...early,rev:restore.rev,opening:true,playToken:G.view(restore,1).playToken};assert(G.remoteAction(restore,1,actual));assert.equal(restore.turn,2);assert.equal(restore.pile.at(-1).id,'4♥');
 assert(!G.remoteAction(restore,0,{...actual,action:{type:'play',ids:['4♠']}}));assert.equal(restore.pile.length,1);
});

test('host can change rules during pre-round setup, invalidating earlier ready commands',()=>{
 const g=G.create(['a','b','c']);const original=g.players.flatMap(p=>p.hand.map(c=>c.id));
 assert(G.action(g,1,{type:'ready'}));const old={action:{type:'ready'},rev:g.rev,rulesRev:0};
 assert(G.configure(g,{ranks:{7:'burn',9:'skip'},lowestOpens:false}));assert.deepEqual(g.players.map(p=>p.ready),[false,false,false]);assert.deepEqual(g.players.flatMap(p=>p.hand.map(c=>c.id)),original);assert.equal(G.view(g,1).config.ranks[7],'burn');
 assert(!G.remoteAction(g,2,old));assert(G.remoteAction(g,2,{...old,rulesRev:1}));assert(G.action(g,0,{type:'ready'}));assert(G.action(g,1,{type:'ready'}));assert.equal(g.phase,'countdown');assert(!G.configure(g,{ranks:{7:'normal'}}));assert(G.begin(g,g.countdownUntil));assert.equal(g.turn,0);assert(!G.configure(g,{ranks:{7:'normal'}}));
});
test('stacked skips count one live player per card; burns take precedence',()=>{
 const c=(r,s='♠')=>({id:r+s,r,s});
 for(const direction of [1,-1])for(const count of [1,2,3,4]){
  const g=G.create(['a','b','c','d','e'],undefined,{ranks:{9:'skip'},fourBurn:false,lowestOpens:false});start(g);g.turn=0;g.direction=direction;g.pile=[];g.players[0].hand=[...E.SUITS.slice(0,count).map(s=>c(9,s)),c(13)];assert(G.action(g,0,{type:'play',ids:E.SUITS.slice(0,count).map(s=>'9'+s)}));assert.equal(g.turn,((count+1)*direction+10)%5);
 }
 const g=G.create(['a','b','c','d'],undefined,{ranks:{9:'skipGlass'},lowestOpens:false});start(g);g.turn=0;g.stock=[];g.pile=[c(9,'♠'),c(9,'♥')];g.players[0].hand=[c(9,'♣'),c(9,'♦'),c(13)];assert(G.action(g,0,{type:'play',ids:['9♣','9♦']}));assert.equal(g.turn,0);assert.equal(g.pile.length,0);assert.equal(g.burned.length,4);assert(!g.last.includes('skip 2'));
 const h=G.create(['a','b','c','d','e'],undefined,{ranks:{9:'skip'},lowestOpens:false});start(h);h.turn=0;h.finished=[1,3];h.pile=[];h.players[0].hand=[c(9),c(9,'♥'),c(13)];assert(G.action(h,0,{type:'play',ids:['9♠','9♥']}));assert.equal(h.turn,0);
});

test('remaining face-down cards become public only at round completion, including after rejoin',()=>{
 const g=G.create(['a','b']);const checkHidden=()=>{for(const i of [0,1])for(const p of G.view(g,i).players){assert(!('revealedDown' in p));assert(!('down' in p));assert(!('hand' in p))}};
 checkHidden();for(let i=0;i<2;i++)assert(G.action(g,i,{type:'ready'}));checkHidden();assert(G.begin(g,g.countdownUntil));checkHidden();
 const c=(r,s='♠')=>({id:r+s,r,s});
 g.stock=[];g.pile=[];g.turn=0;g.openingRank=null;g.players[0].hand=[c(8)];g.players[0].up=[];g.players[0].down=[];
 const expected=g.players[1].down.slice();assert.equal(expected.length,3);
 assert(G.action(g,0,{type:'play',ids:['8♠']}));assert.equal(g.phase,'done');
 for(const model of [g,JSON.parse(JSON.stringify(g))])for(let i=0;i<2;i++){
  const v=JSON.parse(JSON.stringify(G.view(model,i)));assert.deepEqual(v.players[1].revealedDown,expected);assert.deepEqual(v.players[0].revealedDown,[]);assert(!('hand' in v.players[1]));assert.equal(v.players[1].downCount,3);
 }
 const next=G.nextRound(g);assert.equal(next.phase,'setup');for(let i=0;i<2;i++)assert(G.view(next,i).players.every(p=>!('revealedDown' in p)));
});

test('forced table pickup accepts matching face-up groups without allowing mixed, duplicate or hidden cards',()=>{
 const c=(r,s='♠')=>({id:r+s,r,s});const g=G.create(['a','b','c']);start(g);g.turn=1;g.openingRank=null;g.stock=[];g.pile=[c(12)];const p=g.players[1];p.hand=[];p.up=[c(4),c(4,'♥'),c(5)];p.down=[c(11)];
 for(const ids of [[],['4♠','5♠'],['4♠','4♠'],['4♠','11♠']]){assert(!G.action(g,1,{type:'failedUp',ids}));assert.equal(p.up.length,3);assert.equal(g.pile.length,1)}
 assert(!G.action(g,0,{type:'failedUp',ids:['4♠','4♥']}));const command={action:{type:'failedUp',ids:['4♠','4♥']},rev:g.rev,playToken:g.playToken};assert(G.remoteAction(g,1,command));assert.equal(g.turn,2);assert.deepEqual(p.hand.map(c=>c.id),['4♠','4♥','12♠']);assert.deepEqual(p.up.map(c=>c.id),['5♠']);assert.equal(p.down.length,1);
 for(let i=0;i<3;i++){const v=G.view(g,i);assert.equal(v.lastMove.extra.length,2);assert.equal(v.lastMove.count,3);assert(v.last.includes('4♠ 4♥'));assert.equal(v.pileCount,0)}
 g.turn=1;g.pile=[c(12)];p.hand=[];p.up=[c(4),c(4,'♥'),c(2)];assert(!G.action(g,1,{type:'failedUp',ids:['4♠','4♥']}));assert.equal(p.up.length,3)
});

test('larger configurable deals conserve all cards through complete rounds',()=>{
 const names=n=>Array.from({length:n},(_,i)=>'P'+i);let seed=41901;const rng=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 for(const n of [6,8,10])for(const d of [{decks:2,handSize:3,tableSize:3},{decks:1,handSize:1,tableSize:2},{decks:1,handSize:2,tableSize:1},{decks:2,handSize:2,tableSize:1}])for(let k=0;k<5;k++){
  const g=G.create(names(n),rng,undefined,[],d),count=52*d.decks;
  assert.deepEqual(g.deal,d);assert.equal(g.stock.length,count-n*(d.handSize+2*d.tableSize));
  for(const p of g.players){assert.equal(p.hand.length,d.handSize);assert.equal(p.up.length,d.tableSize);assert.equal(p.down.length,d.tableSize)}
  start(g);
  for(let m=0;m<5000&&g.phase==='play';m++){
   const i=g.turn===-1?g.players.findIndex((_,i)=>G.options(g,i).length):g.turn,p=g.players[i],v=G.view(g,i);assert(!v.players.some(p=>'hand'in p||'down'in p));assert.deepEqual(v.hand,p.hand);
   if(v.canBlind)assert(G.action(g,i,{type:'blind',index:0}));else if(v.options.length)assert(G.action(g,i,{type:'play',ids:v.options[0]}));else if(v.canFailUp)assert(G.action(g,i,{type:'failedUp',id:p.up[0].id}));else assert(G.action(g,i,{type:'pickup'}));
   const all=[...g.stock,...g.pile,...g.burned,...g.players.flatMap(p=>[...p.hand,...p.up,...p.down])];assert.equal(all.length,count);assert.equal(new Set(all.map(c=>c.id)).size,count);if(g.phase==='play')assert(!g.finished.includes(g.turn));
  }
  assert.equal(g.phase,'done');
  const next=G.nextRound(g,rng,undefined,{decks:2,handSize:1,tableSize:1});assert.equal(next.players.length,n);assert.equal(next.players[0].hand.length,1);assert.deepEqual(next.players.map(p=>p.losses),g.players.map(p=>p.losses));
 }
 assert.throws(()=>G.create(names(6)));assert.throws(()=>G.create(names(11),rng,undefined,[],{decks:2,handSize:1,tableSize:1}));assert.throws(()=>G.create(names(4),rng,undefined,[],{decks:3,handSize:3,tableSize:3}));assert.throws(()=>G.create(names(4),rng,undefined,[],{decks:1,handSize:0,tableSize:3}));
});

test('second-deck duplicate suits have unique IDs; jump-in burns after four matching ranks and refill respects hand size',()=>{
 const g=G.create(['a','b','c','d','e','f'],undefined,undefined,[],{decks:2,handSize:2,tableSize:2});start(g);const pack=E.deck(2);assert.equal(new Set(pack.map(c=>c.id)).size,104);const take=id=>pack.splice(pack.findIndex(c=>c.id===id),1)[0];
 g.openingRank=null;g.turn=0;g.pile=[take('6♠'),take('6♥')];g.players[1].hand=[take('6♠@2'),take('6♥@2')];g.stock=[take('8♣'),take('9♣'),take('12♣')].filter(Boolean);
 assert(G.action(g,1,{type:'play',ids:['6♠@2','6♥@2']}));assert.equal(g.pile.length,0);assert.equal(g.burned.length,4);assert.equal(g.turn,1);assert.equal(g.players[1].hand.length,2);
});

test('four from hand requires own legal turn; jump-in must complete an existing matching run',()=>{
 const g=G.create(['a','b','c'],undefined,undefined,[],{decks:2,handSize:3,tableSize:3});start(g);
 const pack=E.deck(2),take=id=>pack.find(c=>c.id===id);
 const fours=['4♠','4♥','4♣','4♦'];g.openingRank=null;g.stock=[];g.players[1].hand=fours.map(take);g.turn=0;g.pile=[take('14♠')];
 assert(!G.action(g,1,{type:'play',ids:fours}));assert.deepEqual(G.view(g,1).options,[]);
 g.pile=[take('3♠')];assert(!G.action(g,1,{type:'play',ids:fours}));assert.deepEqual(G.view(g,1).options,[]);
 g.turn=1;g.pile=[take('14♠')];assert(!G.action(g,1,{type:'play',ids:fours}));assert(G.view(g,1).canPickup);
 g.pile=[take('3♠')];assert(G.action(g,1,{type:'play',ids:fours}));assert.equal(g.burned.length,5);assert.equal(g.turn,1);
 g.turn=0;g.pile=[take('6♠')];const sixes=['6♥','6♣','6♦','6♠@2'];g.players[1].hand=sixes.map(take);
 assert(!G.action(g,1,{type:'play',ids:sixes}));assert(!G.action(g,1,{type:'play',ids:sixes.slice(0,2)}));
 const view=G.view(g,1);assert.equal(view.options.length,4);assert(view.options.every((ids,i)=>ids.length===3&&view.minPlay[i]===3));
 assert(G.action(g,1,{type:'play',ids:sixes.slice(1)}));assert.equal(g.pile.length,0);assert.equal(g.turn,1);assert.equal(g.players[1].hand.length,1);
});

test('burn hints expose only legal visible groups for each player, using the full pile',()=>{
 const g=G.create(['A','B']),c=(r,s)=>({r,s,id:r+s});start(g);g.openingRank=null;g.stock=[];g.turn=0;
 g.pile=['♠','♥','♣'].map(s=>c(7,s));g.players[1].hand=[c(7,'♦'),c(10,'♥')];g.players[0].hand=[c(10,'♠'),c(9,'♠')];
 assert.deepEqual(G.view(g,1).burnIds,['7♦']);assert.deepEqual(G.view(g,0).burnIds,['10♠']);
 assert.deepEqual(G.view(g,null).burnIds,[]);
 g.players[1].hand=[];g.players[1].up=[c(7,'♦')];assert.deepEqual(G.view(g,1).burnIds,['7♦']);
 g.players[1].up=[];g.players[1].down=[c(7,'♦')];g.turn=1;assert.deepEqual(G.view(g,1).burnIds,[]);
 g.players[1].hand=[c(10,'♥')];g.turn=0;assert.deepEqual(G.view(g,1).burnIds,[]);
});
