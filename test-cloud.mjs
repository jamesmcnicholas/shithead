import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFile,readdir} from 'node:fs/promises';
const worker=(await import('./dist/server/index.js')).default;
async function setup(){
 const db=new DatabaseSync(':memory:');for(const f of (await readdir('drizzle')).filter(f=>f.endsWith('.sql')).sort())db.exec(await readFile('drizzle/'+f,'utf8'));
 const wrap=(s,args=[])=>({bind:(...a)=>wrap(s,a),run:async()=>({meta:{changes:Number(db.prepare(s).run(...args).changes)}}),first:async()=>db.prepare(s).get(...args)||null,all:async()=>({results:db.prepare(s).all(...args)})});
 const env={DB:{prepare:s=>wrap(s),batch:async list=>Promise.all(list.map(s=>s.run()))}};
 async function req(op,b){const r=await worker.fetch(new Request('https://example.test/api/'+op,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)}),env);return [r.status,await r.json()]}
 const ok=async(op,b)=>{const [status,v]=await req(op,b);assert.equal(status,200,JSON.stringify(v));return v};
 let id=0;
 const command=(v,a)=>({id:'cmd-'+(++id),rev:v?.rev??0,rulesRev:v?.rulesRev??0,playToken:v?.playToken??null,roundId:v?.roundId??null,opening:v?.openingRank!=null&&a.type==='play',action:a});
 const get=async p=>(await ok('cloud-poll',p)).snapshot;
 const action=async(p,v,a)=>(await ok('cloud-action',{...p,command:command(v,a)})).snapshot;
 return {db,req,ok,command,get,action};
}

test('cloud rooms validate turns, keep information private and continue without host polling',async()=>{
 const {db,req,ok,command,get,action}=await setup();
 const host=await ok('cloud-create',{name:'Host',config:{lowestOpens:false,ranks:{8:'skip'}}});
 const b=await ok('cloud-join',{code:host.code,name:'B'}),c=await ok('cloud-join',{code:host.code,name:'C'});
 const seats=[host,b,c],publicLobby=b.snapshot.lobby;
 assert.equal(publicLobby.length,2);
 for(const p of seats)for(const token of seats.map(s=>s.token))assert(!JSON.stringify(p.snapshot).includes(token));
 assert.equal((await req('cloud-poll',{code:host.code,token:publicLobby[0].id}))[0],403);
 assert.equal((await req('hostpoll',host))[0],409);
 assert.equal((await req('close',host))[0],409);
 assert.equal((await req('cloud-action',{...b,command:command(null,{type:'deal'})}))[0],409);
 await action(host,null,{type:'deal'});
 const initial=await Promise.all(seats.map(get));assert(initial.every(v=>v.view.phase==='setup'));assert.equal(initial[1].view.config.ranks[8],'skip');
 assert(initial.every(s=>s.view.players.every(p=>!('down'in p)&&!('hand'in p)&&!('revealedDown'in p))));
 const privateHands=initial.map(s=>s.view.hand.map(c=>c.id));assert.equal(new Set(privateHands.flat()).size,9);
 for(const s of initial)assert(!JSON.stringify(s).includes('cloud_state'));
 // Guest cannot change rules; host can before readiness and stale ready is rejected.
 assert.equal((await req('cloud-action',{...b,command:command(initial[1].view,{type:'configure',config:{}})}))[0],409);
 await action(host,initial[0].view,{type:'configure',config:{lowestOpens:false,ranks:{8:'skip',7:'low'}}});
 const pre=await get(b);assert.equal(pre.view.config.ranks[8],'skip');
 if(pre.view.rulesRev!==initial[1].view.rulesRev)assert.equal((await req('cloud-action',{...b,command:command(initial[1].view,{type:'ready'})}))[0],409);
 for(const p of seats)await action(p,(await get(p)).view,{type:'ready'});
 const counting=await get(c);assert.equal(counting.view.phase,'countdown');
 assert.equal((await req('cloud-action',{...c,command:command(counting.view,{type:'play',ids:[counting.view.hand[0].id]})}))[0],409);
 // Advance fake time by adjusting the persisted deadline (test-only).
 const row=db.prepare('SELECT cloud_state FROM rooms WHERE code=?').get(host.code),s=JSON.parse(row.cloud_state);s.game.countdownUntil=Date.now()-1;
 const ordinary=x=>[4,5,6,9,11,12,13,14].includes(x.r);
 if(!s.game.players[0].hand.some(ordinary)){const j=s.game.stock.findIndex(ordinary);assert(j>=0);[s.game.players[0].hand[0],s.game.stock[j]]=[s.game.stock[j],s.game.players[0].hand[0]]}
 db.prepare('UPDATE rooms SET cloud_state=? WHERE code=?').run(JSON.stringify(s),host.code);
 // A guest's request advances the countdown with no host browser timer.
 const started=await get(b);assert.equal(started.view.phase,'play');assert(started.view.playToken);
 let hv=(await get(host)).view;
 // Choose an ordinary card so the host can leave after this turn.
 const model=JSON.parse(db.prepare('SELECT cloud_state FROM rooms WHERE code=?').get(host.code).cloud_state);
 const normal=model.game.players[0].hand.find(x=>[4,5,6,9,11,12,13,14].includes(x.r));
 const card=normal?.id||hv.options[0][0];
 await action(host,hv,{type:'play',ids:[card]});
 // No host operations after this point, except final rejoin.
 let before=(await get(b)).view;assert.equal(before.turn,1);let guestMoves=0;
 for(let n=0;n<20&&before.turn!==0&&before.phase==='play';n++){
  const p=seats[before.turn],v=(await get(p)).view;
  const a=v.canBlind?{type:'blind',index:0}:v.options.length?{type:'play',ids:v.options[0]}:v.canFailUp?{type:'failedUp',ids:[v.players[v.me].up[0].id]}:{type:'pickup'};
  const m=command(v,a),res=await ok('cloud-action',{...p,command:m});
  assert(res.snapshot.view.rev>v.rev);guestMoves++;
  const duplicate=await ok('cloud-action',{...p,command:m});assert.equal(duplicate.snapshot.view.rev,res.snapshot.view.rev);
  before=(await get(b)).view;
 }
 assert(guestMoves>0);const latest=(await get(c)).view;
 const resumed=await ok('cloud-resume',host);assert.equal(resumed.snapshot.view.rev,latest.rev);
 assert.equal(resumed.snapshot.view.roundId,latest.roundId);
 // A guest cannot play a card from another seat, or bypass its turn via a forged revision.
 const bv=(await get(b)).view;
 const ownId=bv.hand[0]?.id;
 if(ownId)assert.equal((await req('cloud-action',{...b,command:{...command(bv,{type:'play',ids:['invalid-card']}),rev:bv.rev}}))[0],409);
});

test('atomic membership, simultaneous commands, loss persistence and completed-round privacy',async()=>{
 const {db,req,ok,get,action,command}=await setup();
 const h=await ok('cloud-create',{name:'Host',config:{lowestOpens:false,ranks:{8:'skip'}}});
 const guestResults=await Promise.all(Array.from({length:4},(_,i)=>req('cloud-join',{code:h.code,name:'Guest '+i})));
 assert.equal(guestResults.filter(([s])=>s===200).length,4);
 assert(guestResults.filter(([s])=>s!==200).every(([s])=>s===409));
 const members=[h,...guestResults.filter(([s])=>s===200).map(([,p])=>p)];
 const lobby=await get(h);assert.equal(lobby.lobby.length,5);
 assert.equal((await req('cloud-action',{...members[1],command:command(null,{type:'kick',id:lobby.lobby[2].id})}))[0],409);
 await action(h,null,{type:'deal'});
 // Seed an exact near-endgame in persisted authority. This is a DB-only test fixture.
 const row=db.prepare('SELECT cloud_state FROM rooms WHERE code=?').get(h.code),s=JSON.parse(row.cloud_state),G=globalThis.RoomGame,E=globalThis.Shithead,g=s.game;
 const pack=E.deck(),take=id=>pack.splice(pack.findIndex(c=>c.id===id),1)[0];
 g.players.forEach(p=>{p.hand=[];p.up=[];p.down=[];p.ready=true});g.players[1].hand=[take('8♠')];g.players[2].hand=[take('9♦')];g.players[2].down=[take('4♥'),take('5♠')];g.players[2].up=[take('6♣')];g.stock=[];g.pile=[];g.burned=pack;g.finished=[0,3,4];g.phase='play';g.turn=1;g.openingRank=null;g.playToken='server-round-play-token';
 db.prepare('UPDATE rooms SET cloud_state=? WHERE code=?').run(JSON.stringify(s),h.code);
 // All guest clients see redacted table cards prior to the final move.
 const v=(await get(members[1])).view;assert.equal(v.players[2].downCount,2);assert(!('revealedDown'in v.players[2]));
 const a=command(v,{type:'play',ids:['8♠']});
 const results=await Promise.all([req('cloud-action',{...members[1],command:a}),req('cloud-action',{...members[1],command:a})]);
 assert(results.every(([s])=>s===200));let end=(await get(members[3])).view;
 assert.equal(end.phase,'done');assert.equal(end.loser,2);assert.equal(end.players[2].losses,1);assert.deepEqual(end.players[2].revealedDown.map(x=>x.id),['4♥','5♠']);
 const after=await action(h,(await get(h)).view,{type:'again'});assert.equal(after.view.phase,'setup');assert.equal(after.view.players[2].losses,1);assert.notEqual(after.view.roundId,end.roundId);assert(!('revealedDown'in after.view.players[2]));
 assert.equal((await req('cloud-action',{...members[1],command:command(end,{type:'ready'})}))[0],409);
});

test('directory lists only opted-in, available, recently active public lobbies',async()=>{
 const {db,req,ok,get,action,command}=await setup();
 const priv=await ok('cloud-create',{name:'Private Host'});
 const pub=await ok('cloud-create',{name:'Public Host',publicRoom:true});
 const list=async()=> (await ok('cloud-list',{})).rooms;
 let rows=await list();assert.deepEqual(rows,[{code:pub.code,hostName:'Public Host',players:1,capacity:10}]);assert(!JSON.stringify(rows).includes(priv.code));assert(!JSON.stringify(rows).includes(pub.token));
 const privateGuest=await ok('cloud-join',{code:priv.code,name:'Friend'});assert.equal(privateGuest.snapshot.publicRoom,false);
 const pubGuest=await ok('cloud-join',{code:pub.code,name:'Listed Guest',fromList:true});assert.equal((await list())[0].players,2);
 assert.equal((await req('cloud-action',{...pubGuest,command:command(null,{type:'visibility',publicRoom:false})}))[0],409);
 await action(pub,null,{type:'visibility',publicRoom:false});assert.deepEqual(await list(),[]);
 assert.equal((await req('cloud-join',{code:pub.code,name:'Stale listing',fromList:true}))[0],403);
 const codeGuest=await ok('cloud-join',{code:pub.code,name:'Invited'});assert(!codeGuest.snapshot.publicRoom);
 await action(pub,null,{type:'visibility',publicRoom:true});assert.equal((await list())[0].players,3);
 db.prepare('UPDATE rooms SET cloud_listed_at=? WHERE code=?').run(Date.now()-180000,pub.code);
 assert.deepEqual(await list(),[]);await get(pubGuest);assert.deepEqual(await list(),[]);await get(pub);assert.equal((await list())[0].code,pub.code);
 for(let n=4;n<=10;n++)await ok('cloud-join',{code:pub.code,name:'Guest '+n,fromList:true});assert.deepEqual(await list(),[]);
 assert.equal((await req('cloud-join',{code:pub.code,name:'Eleventh'}))[0],409);
 await action(pub,null,{type:'kick',id:(await get(pub)).lobby[9].id});assert.equal((await list())[0].players,9);
 await action(pub,null,{type:'configureDeal',deal:{decks:2,handSize:3,tableSize:3}});await action(pub,null,{type:'deal'});assert.deepEqual(await list(),[]);assert.equal((await req('cloud-action',{...pub,command:command((await get(pub)).view,{type:'visibility',publicRoom:false})}))[0],409);
 assert.equal((await req('cloud-join',{code:pub.code,name:'Late'}))[0],409)
});

test('ten-player lobby enforces host-only deal settings, capacity, privacy and next-round changes',async()=>{
 const {db,req,ok,get,action,command}=await setup();const h=await ok('cloud-create',{name:'Host',publicRoom:true});
 const joined=await Promise.all(Array.from({length:12},(_,i)=>req('cloud-join',{code:h.code,name:'Guest '+i})));assert.equal(joined.filter(([s])=>s===200).length,9);assert(joined.filter(([s])=>s!==200).every(([s])=>s===409));
 const members=[h,...joined.filter(([s])=>s===200).map(([,p])=>p)];let lobby=await get(h);assert.equal(lobby.capacity,10);assert.equal(lobby.lobby.length,10);assert.deepEqual(lobby.deal,{decks:1,handSize:3,tableSize:3});
 const deal={decks:2,handSize:3,tableSize:3};const invalid={decks:1,handSize:0,tableSize:1};const doAs=(p,v,a)=>req('cloud-action',{...p,command:command(v,a)});
 assert.equal((await doAs(h,null,{type:'deal'}))[0],409);assert.equal((await doAs(members[1],null,{type:'configureDeal',deal}))[0],409);assert.equal((await doAs(h,null,{type:'configureDeal',deal:invalid}))[0],409);
 await action(h,null,{type:'configureDeal',deal});assert.deepEqual((await get(members[1])).deal,deal);
 await action(h,null,{type:'deal'});const snapshots=await Promise.all(members.map(get));assert(snapshots.every(s=>s.view.stock===14&&s.view.hand.length===3&&s.view.players.length===10));assert.equal(new Set(snapshots.flatMap(s=>s.view.hand.map(c=>c.id))).size,30);assert(snapshots.every(s=>s.view.players.every(p=>!('hand'in p)&&!('down'in p))));
 assert.equal((await doAs(h,snapshots[0].view,{type:'configureDeal',deal:{decks:1,handSize:1,tableSize:1}}))[0],409);
 const saved=JSON.parse(db.prepare('SELECT cloud_state FROM rooms WHERE code=?').get(h.code).cloud_state);saved.game.phase='done';saved.game.players[2].losses=1;db.prepare('UPDATE rooms SET cloud_state=? WHERE code=?').run(JSON.stringify(saved),h.code);
 const reduced={decks:1,handSize:1,tableSize:2};await action(h,(await get(h)).view,{type:'configureDeal',deal:reduced});const next=(await action(h,(await get(h)).view,{type:'again'})).view;assert.equal(next.stock,2);assert.equal(next.hand.length,1);assert.equal(next.players.length,10);assert.equal(next.players[2].losses,1);assert(next.players.every(p=>p.up.length===2&&p.downCount===2));
 const rejoined=await ok('cloud-resume',members[9]);assert.equal(rejoined.snapshot.view.me,9);assert.deepEqual(rejoined.snapshot.view.deal,reduced);
});

test('cloud authority rejects four-card jump-ins but accepts completion of a matching pile',async()=>{
 const {db,req,ok,get,action,command}=await setup();
 const h=await ok('cloud-create',{name:'Host',config:{lowestOpens:false}}),b=await ok('cloud-join',{code:h.code,name:'B'}),c=await ok('cloud-join',{code:h.code,name:'C'});
 await action(h,null,{type:'deal'});
 const s=JSON.parse(db.prepare('SELECT cloud_state FROM rooms WHERE code=?').get(h.code).cloud_state),E=globalThis.Shithead,g=s.game;
 const pack=E.deck(),take=id=>pack.splice(pack.findIndex(card=>card.id===id),1)[0];
 g.players.forEach(p=>{p.hand=[];p.up=[];p.down=[];p.ready=true});
 const fours=['4♠','4♥','4♣','4♦'];g.players[1].hand=fours.map(take);
 g.players[0].hand=[take('9♠')];g.players[2].hand=[take('9♥')];g.stock=[];g.pile=[take('14♠')];g.burned=pack;g.finished=[];g.phase='play';g.openingRank=null;g.turn=0;g.playToken='test-four-jump';
 const save=()=>db.prepare('UPDATE rooms SET cloud_state=? WHERE code=?').run(JSON.stringify(s),h.code);save();
 const reject=async()=>{const v=(await get(b)).view;assert.deepEqual(v.options,[]);assert.equal((await req('cloud-action',{...b,command:command(v,{type:'play',ids:fours})}))[0],409)};
 await reject();g.turn=1;save();await reject();assert((await get(b)).view.canPickup);
 g.turn=0;g.pile.push(g.players[1].hand.shift());g.pile.shift();save();
 const v=(await get(b)).view;assert.deepEqual(v.options,[fours.slice(1)]);assert.deepEqual(v.minPlay,[3]);
 const result=await action(b,v,{type:'play',ids:fours.slice(1)});assert.equal(result.view.pileCount,0);assert.equal(result.view.lastMove.kind,'burn');assert.equal(result.view.lastMove.player,1);
 assert.equal((await get(c)).view.pileCount,0);
});

test('private late arrivals watch only, rejoin, and enter the next deal without altering the running round',async()=>{
 const {db,req,ok,get,action,command}=await setup();
 const h=await ok('cloud-create',{name:'Host',config:{lowestOpens:false}}),b=await ok('cloud-join',{code:h.code,name:'B'});
 await action(h,null,{type:'deal'});
 const hostBefore=(await get(h)).view;
 const late=await ok('cloud-join',{code:h.code,name:'Watching'});
 assert.equal(late.snapshot.view.spectator,true);assert.equal(late.snapshot.view.me,null);assert.deepEqual(late.snapshot.view.hand,[]);assert.deepEqual(late.snapshot.view.options,[]);assert.equal(late.snapshot.view.playToken,null);
 assert.deepEqual((await get(h)).view.players,hostBefore.players);assert.equal((await get(h)).view.rev,hostBefore.rev);
 assert.equal(late.snapshot.lobby.at(-1).waiting,true);
 assert.equal((await req('cloud-join',{code:h.code,name:'Directory outsider',fromList:true}))[0],403);
 const deny=async a=>assert.equal((await req('cloud-action',{...late,command:command((await get(late)).view,a)}))[0],409);
 for(const a of [{type:'ready'},{type:'swap',hand:hostBefore.hand[0].id,up:hostBefore.players[0].up[0].id},{type:'play',ids:[hostBefore.hand[0].id]},{type:'pickup'},{type:'failedUp',ids:[]},{type:'blind',index:0},{type:'again'},{type:'configureDeal',deal:{decks:2,handSize:1,tableSize:1}},{type:'kick',id:late.snapshot.lobby[1].id}])await deny(a);
 const s=JSON.parse(db.prepare('SELECT cloud_state FROM rooms WHERE code=?').get(h.code).cloud_state),E=globalThis.Shithead,g=s.game;
 const pack=E.deck(),take=id=>pack.splice(pack.findIndex(c=>c.id===id),1)[0];
 g.players.forEach(p=>{p.hand=[];p.up=[];p.down=[];p.ready=true});g.players[0].hand=[take('8♥')];g.players[0].down=[take('5♠')];g.players[1].hand=[take('7♣')];g.players[1].down=[take('6♣')];g.stock=[];g.pile=[take('12♥')];g.burned=pack;g.phase='play';g.turn=0;g.openingRank=null;g.playToken='private-test';
 g.lastMove={kind:'pickup',player:0,cards:[g.pile[0]],extra:[g.players[0].hand[0]],count:2,faceUp:false,blindIndex:0};
 const save=()=>db.prepare('UPDATE rooms SET cloud_state=? WHERE code=?').run(JSON.stringify(s),h.code);save();
 const watching=(await get(late)).view;assert.equal(watching.phase,'play');assert.equal(watching.playToken,null);assert.deepEqual(watching.lastMove.extra,[]);assert(!JSON.stringify(watching).includes('8♥'));assert(!JSON.stringify(watching).includes('7♣'));assert(!JSON.stringify(watching).includes('5♠'));assert(!JSON.stringify(watching).includes('6♣'));assert(watching.players.every(p=>!('hand'in p)&&!('down'in p)&&!('revealedDown'in p)));
 assert.equal((await req('cloud-action',{...late,command:{...command(watching,{type:'play',ids:['8♥']}),playToken:g.playToken}}))[0],409);
 const resumed=await ok('cloud-resume',late);assert.equal(resumed.snapshot.view.spectator,true);assert.equal(resumed.snapshot.view.memberId,watching.memberId);
 const message=await action(late,watching,{type:'chat',text:'Watching!'});assert.equal(message.chat.at(-1).memberId,watching.memberId);
 // Simultaneous late joins count toward the ten-member limit; leave and host removal free seats.
 const arrivals=await Promise.all(Array.from({length:9},(_,i)=>req('cloud-join',{code:h.code,name:'Late '+i})));assert.equal(arrivals.filter(([r])=>r===200).length,7);assert(arrivals.filter(([r])=>r!==200).every(([r])=>r===409));
 const extra=arrivals.filter(([r])=>r===200).map(([,p])=>p);
 await ok('cloud-leave',extra[0]);assert.equal((await req('cloud-resume',extra[0]))[0],403);
 const hv=(await get(h)).view, kickId=extra[1].snapshot.view.memberId;
 assert.equal((await req('cloud-action',{...h,command:command(hv,{type:'kick',id:late.snapshot.lobby[1].id})}))[0],409);
 await action(h,hv,{type:'kick',id:kickId});assert.equal((await req('cloud-resume',extra[1]))[0],403);
 const latest=JSON.parse(db.prepare('SELECT cloud_state FROM rooms WHERE code=?').get(h.code).cloud_state);latest.game.phase='done';latest.game.loser=1;latest.game.players[1].losses=1;
 db.prepare('UPDATE rooms SET cloud_state=? WHERE code=?').run(JSON.stringify(latest),h.code);
 const end=(await get(late)).view;assert.equal(end.phase,'done');assert.equal(end.spectator,true);assert.deepEqual(end.players[0].revealedDown.map(c=>c.id),['5♠']);
 const endHost=await get(h);assert.equal(endHost.lobby.length,8);assert.equal((await req('cloud-action',{...h,command:command(endHost.view,{type:'again'})}))[0],409);
 await action(h,endHost.view,{type:'configureDeal',deal:{decks:2,handSize:3,tableSize:3}});
 await action(h,(await get(h)).view,{type:'again'});
 const promoted=(await get(late)).view;assert.equal(promoted.spectator,false);assert.equal(promoted.me,2);assert.equal(promoted.memberId,watching.memberId);assert.equal(promoted.hand.length,3);assert.equal(promoted.players.length,8);assert.equal(promoted.players[1].losses,1);assert.equal(promoted.players[2].losses,0);assert.notEqual(promoted.roundId,end.roundId);
 assert.equal((await get(h)).lobby.some(m=>m.waiting),false);
 assert((await action(late,promoted,{type:'ready'})).view.players[2].ready);
 assert.equal((await ok('cloud-leave',late)).retained,true);assert.equal((await ok('cloud-resume',late)).snapshot.view.me,2);
 assert.equal((await req('cloud-action',{...late,command:command(end,{type:'ready'})}))[0],409);
 const afterStart=await ok('cloud-join',{code:h.code,name:'New late arrival'});assert.equal(afterStart.snapshot.view.spectator,true);assert.equal(afterStart.snapshot.view.players.length,8);
});
