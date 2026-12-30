import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFile,readdir} from 'node:fs/promises';
import './build.mjs';
const db=new DatabaseSync(':memory:');for(const f of (await readdir('drizzle')).filter(f=>f.endsWith('.sql')).sort())db.exec(await readFile('drizzle/'+f,'utf8'));
const wrap=(s,args=[])=>({bind:(...a)=>wrap(s,a),run:async()=>({meta:{changes:Number(db.prepare(s).run(...args).changes)}}),first:async()=>db.prepare(s).get(...args)||null,all:async()=>({results:db.prepare(s).all(...args)})});
const env={DB:{prepare:s=>wrap(s),batch:async list=>Promise.all(list.map(s=>s.run()))}};
const worker=(await import('../dist/server/index.js')).default;
const server=createServer(async(req,res)=>{
 try{const chunks=[];for await(const c of req)chunks.push(c);
 const data=Buffer.concat(chunks),headers=new Headers();for(const[k,v]of Object.entries(req.headers))if(v!==undefined)headers.set(k,Array.isArray(v)?v.join(','):v);
 const r=await worker.fetch(new Request('http://'+req.headers.host+req.url,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:data}),env);
 // Preview-only tied opening rank, while retaining the actual readiness/countdown path.
 if(req.method==='GET'&&req.url==='/rooms.html?fixture=countdown'){
  const seed=`const deal=G.create;G.create=(...args)=>{const g=deal(...args),pack=E.deck(),take=id=>pack.splice(pack.findIndex(c=>c.id===id),1)[0];g.players[0].hand=['4♠','8♠','9♠'].map(take);g.players[1].hand=['4♥','8♥','9♥'].map(take);for(let i=2;i<g.players.length;i++)g.players[i].hand=pack.splice(0,3);for(const p of g.players){p.up=pack.splice(0,3);p.down=pack.splice(0,3);p.ready=false}g.stock=pack;g.config=E.normalizeConfig(null);return g};`;
  res.statusCode=200;res.setHeader('content-type','text/html; charset=utf-8');res.end((await r.text()).replace('</body>','<script>window.__legacyFixture=true;'+seed+'</script></body>'));return
 }
 // Preview-only endgame with unrevealed cards under visible cards.
 if(req.method==='GET'&&['/?fixture=reveal','/rooms.html?fixture=reveal'].includes(req.url)){
  const common=`function seedReveal(g){const pack=E.deck(),take=id=>pack.splice(pack.findIndex(c=>c.id===id),1)[0];g.players[0].hand=[take('8♠')];g.players[0].up=[];g.players[0].down=[];for(let i=1;i<g.players.length;i++){g.players[i].hand=pack.splice(0,3);g.players[i].up=pack.splice(0,3);g.players[i].down=pack.splice(0,3)}for(const p of g.players)p.ready=true;g.stock=[];g.burned=pack;g.phase='play';g.turn=0;g.openingRank=null;g.config=E.normalizeConfig(null);g.last='Final move';return g}`;
  const method=req.url.startsWith('/rooms')?`const normalDeal=G.create;G.create=(...args)=>{G.create=normalDeal;return seedReveal(normalDeal(...args))};`:`seedReveal(game);settings=game.config;render();`;
  res.statusCode=200;res.setHeader('content-type','text/html; charset=utf-8');res.end((await r.text()).replace('</body>','<script>window.__legacyFixture=true;'+common+method+'</script></body>'));return
 }
 // Preview-only near-finished round for verifying room-scoped loss badges and empty stock.
 if(req.method==='GET'&&req.url==='/rooms.html?fixture=losses'){
  const seed=`const normalDeal=G.create;G.create=(...args)=>{const g=normalDeal(...args),pack=E.deck(),take=id=>pack.splice(pack.findIndex(c=>c.id===id),1)[0];g.players[0].hand=[take('8♠')];g.players[0].up=[];g.players[0].down=[];for(let i=1;i<g.players.length;i++){g.players[i].hand=pack.splice(0,3);g.players[i].up=[];g.players[i].down=[]}g.stock=[];g.burned=pack;g.phase='play';g.turn=0;g.openingRank=null;g.config=E.normalizeConfig(null);G.create=normalDeal;return g};`;
  res.statusCode=200;res.setHeader('content-type','text/html; charset=utf-8');res.end((await r.text()).replace('</body>','<script>window.__legacyFixture=true;'+seed+'</script></body>'));return
 }
 // Preview-only blind-card fixture, with a failed reveal followed by a legal one.
 if(req.method==='GET'&&['/?fixture=blind','/rooms.html?fixture=blind'].includes(req.url)){
  const common=`function seedBlind(g){const pack=E.deck(),take=id=>pack.splice(pack.findIndex(c=>c.id===id),1)[0];g.pile=[take('12♥')];g.players[0].hand=[];g.players[0].up=[];g.players[0].down=['4♠','6♠'].map(take);g.players[1].hand=[];g.players[1].up=[];g.players[1].down=['9♥','10♥'].map(take);for(let i=2;i<g.players.length;i++){g.players[i].hand=pack.splice(0,3);g.players[i].up=pack.splice(0,3);g.players[i].down=pack.splice(0,3)}for(const p of g.players)p.ready=true;g.stock=[];g.burned=pack;g.phase='play';g.turn=0;g.openingRank=null;g.config=E.normalizeConfig(null);g.last='Blind reveal test';return g}`;
  const method=req.url.startsWith('/rooms')?`const originalCreate=G.create;G.create=(...args)=>seedBlind(originalCreate(...args));`:`seedBlind(game);settings=game.config;render();`;
  res.statusCode=200;res.setHeader('content-type','text/html; charset=utf-8');res.end((await r.text()).replace('</body>','<script>window.__legacyFixture=true;'+common+method+'</script></body>'));return
 }
 // Preview-only fixture: guaranteed four-of-a-kind jump and clockwise layout.
 if(req.method==='GET'&&['/?fixture=jump','/rooms.html?fixture=jump'].includes(req.url)){
  const common=`function seedJump(g,jumper){const pack=E.deck(),take=id=>pack.splice(pack.findIndex(c=>c.id===id),1)[0];g.pile=['7♠','7♥','7♣'].map(take);g.players[jumper].hand=['7♦','8♦','12♦'].map(take);for(let i=0;i<g.players.length;i++){const p=g.players[i];if(i!==jumper)p.hand=pack.splice(0,3);p.up=pack.splice(0,3);p.down=pack.splice(0,3);p.ready=true}g.stock=pack;g.burned=[];g.phase='play';g.turn=(jumper+1)%g.players.length;g.openingRank=null;g.config=E.normalizeConfig(null);g.last='Test jump-in';return g}`;
  const method=req.url.startsWith('/rooms')?`const originalCreate=G.create;G.create=(...args)=>seedJump(originalCreate(...args),0);`:`seedJump(game,0);settings=game.config;render();`;
  res.statusCode=200;res.setHeader('content-type','text/html; charset=utf-8');res.end((await r.text()).replace('</body>','<script>window.__legacyFixture=true;'+common+method+'</script></body>'));return
 }
 // Preview-only fixture: two matching inaccessible table cards, one different rank.
 if(req.method==='GET'&&['/?fixture=multiup','/rooms.html?fixture=multiup'].includes(req.url)){
  const common=`function seedMultiUp(g,actor){const pack=E.deck(),take=id=>pack.splice(pack.findIndex(c=>c.id===id),1)[0];g.pile=[take('12♥')];g.players[actor].hand=[];g.players[actor].up=['4♠','4♥','5♠'].map(take);g.players[actor].down=['8♣','9♣','11♣'].map(take);for(let i=0;i<g.players.length;i++)if(i!==actor){g.players[i].hand=pack.splice(0,3);g.players[i].up=pack.splice(0,3);g.players[i].down=pack.splice(0,3)}for(const p of g.players)p.ready=true;g.stock=[];g.burned=pack;g.phase='play';g.turn=actor;g.openingRank=null;g.config=E.normalizeConfig(null);g.last='Matching table pickup';return g}`;
  const method=req.url.startsWith('/rooms')?`const normalDeal=G.create;G.create=(...args)=>{G.create=normalDeal;return seedMultiUp(normalDeal(...args),1)};`:`seedMultiUp(game,0);settings=game.config;render();`;
  res.statusCode=200;res.setHeader('content-type','text/html; charset=utf-8');res.end((await r.text()).replace('</body>','<script>window.__legacyFixture=true;'+common+method+'</script></body>'));return
 }
 // Preview-only regression fixture: exercise the real endgame controls.
 if(['/?fixture=faceup','/?fixture=pickup'].includes(req.url)&&req.method==='GET'){
  const seed=`<script>const pack=E.deck(),take=(id)=>pack.splice(pack.findIndex(c=>c.id===id),1)[0];game.players[0]={hand:[],up:['4♠','5♥','8♦'].map(take),down:[take('6♠')]};if(location.search.includes('pickup')){game.players[0].hand=game.players[0].up;game.players[0].up=[];}game.players[1]={hand:['2♣','3♦','10♥'].map(take),up:['9♣','11♣','13♠'].map(take),down:['6♣','7♣','8♣'].map(take)};game.stock=[];game.pile=location.search.includes('pickup')?['4♥','5♦','6♥','7♦','5♣','8♥','9♦','11♦','12♥'].map(take):[take('12♥')];game.burned=pack;game.phase='play';game.turn=0;game.openingRank=null;game.config=E.normalizeConfig(null);settings=game.config;game.last='Fixture: no face-up play.';render();</script>`;
  res.statusCode=200;res.setHeader('content-type','text/html; charset=utf-8');res.end((await r.text()).replace('</body>',seed+'</body>'));return
 }
 res.statusCode=r.status;for(const[k,v]of r.headers)res.setHeader(k,v);res.end(Buffer.from(await r.arrayBuffer()));
 }catch(e){console.error(e);res.statusCode=500;res.end('Development server error')}
});
const arg=(key,fallback)=>{const i=process.argv.indexOf(key);return i>=0?process.argv[i+1]:fallback};
server.listen(Number(arg('--port',process.env.PORT||4173)),arg('--host','0.0.0.0'),()=>console.log('Development room server ready'));
