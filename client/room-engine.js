(function(root){
'use strict';
const E=root.Shithead||(typeof require==='function'?require('./engine.js'):null);
const rank=c=>c.r, total=E.total;
const sort=a=>a.sort((a,b)=>a.r-b.r||E.SUITS.indexOf(a.s)-E.SUITS.indexOf(b.s));
const rand=()=>{if(globalThis.crypto?.getRandomValues)return crypto.getRandomValues(new Uint32Array(1))[0]/4294967296;return Math.random()};
const MAX_PLAYERS=10, DEFAULT_DEAL=Object.freeze({decks:1,handSize:3,tableSize:3});
const validDeal=d=>!!d&&[1,2].includes(d.decks)&&[1,2,3].includes(d.handSize)&&[1,2,3].includes(d.tableSize);
const dealOf=g=>g?.deal||DEFAULT_DEAL;
const dealStats=(d,n)=>({required:n*(d.handSize+2*d.tableSize),remaining:52*d.decks-n*(d.handSize+2*d.tableSize)});
const fitsDeal=(d,n)=>validDeal(d)&&Number.isInteger(n)&&n>=2&&n<=MAX_PLAYERS&&dealStats(d,n).remaining>=0;
function create(names,rng=rand,input=E.DEFAULT_CONFIG,losses=[],deal=DEFAULT_DEAL){
 if(!fitsDeal(deal,names.length))throw Error('The deal does not fit the number of players');
 deal={decks:deal.decks,handSize:deal.handSize,tableSize:deal.tableSize};
 const stock=E.deck(deal.decks);for(let i=stock.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[stock[i],stock[j]]=[stock[j],stock[i]]}
 const players=names.map((name,i)=>({name,hand:[],up:[],down:[],ready:false,losses:Number.isSafeInteger(losses[i])&&losses[i]>=0?losses[i]:0}));
 for(const z of ['down','up','hand'])for(let j=0;j<(z==='hand'?deal.handSize:deal.tableSize);j++)for(const p of players)p[z].push(stock.pop());
 for(const p of players){sort(p.hand);sort(p.up)}
 return {players,deal,stock,pile:[],burned:[],turn:0,direction:1,config:E.normalizeConfig(input),phase:'setup',rulesRev:0,winner:null,loser:null,finished:[],moves:0,rev:0,last:'Swap starting cards, then tap Ready.',seen:{},events:[],lastMove:null}
}
const zone=(g,i)=>E.zone(g,i);
const cards=(g,i)=>g.players[i][zone(g,i)];
const live=(g,i)=>!g.finished.includes(i);
const next=(g,i,exclude=-1)=>{for(let n=1;n<=g.players.length;n++){const j=(i+n*(g.direction||1)+g.players.length)%g.players.length;if(live(g,j)&&j!==exclude)return j}return i};
function skipNext(g,i,count){const exclude=total(g.players[i])===0?i:-1;let turn=i;for(let n=0;n<=count;n++)turn=next(g,turn,exclude);return turn}
function emit(g,s,move=null){g.last=s;g.lastMove=move;g.rev++;g.events.push(s);if(g.events.length>80)g.events.shift()}
function canPlay(g,i,ids){
 if(g.phase!=='play'||!live(g,i)||!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)return false;
 const z=zone(g,i),cs=ids.map(id=>cards(g,i).find(c=>c.id===id));
 if(cs.some(x=>!x))return false;
 if(g.openingRank!=null)return z==='hand'&&cs.every(c=>c.r===g.openingRank);
 if(z==='down')return g.turn===i&&cs.length===1;
 const r=rank(cs[0]);return cs.every(c=>c.r===r)&&(E.fourOverride(g,r,cs.length)||(g.turn===i&&E.legalRank(g,r)))
}
function options(g,i){if(g.phase!=='play'||!live(g,i)||zone(g,i)==='down')return [];
 return E.playGroups(cards(g,i),ids=>canPlay(g,i,ids))
}
// Encode two-deck positions compactly and losslessly so long rounds do not
// make the persisted room exceed D1's row size. Old games retain their keys.
function positionKey(g){
 const zones=[g.stock,g.pile,...g.players.flatMap(p=>[p.hand,p.up,p.down])];
 if(dealOf(g).decks===1)return JSON.stringify([g.turn,g.direction,g.stock.map(c=>c.id),g.pile.map(c=>c.id),g.players.map(p=>[p.hand.map(c=>c.id),p.up.map(c=>c.id),p.down.map(c=>c.id)])]);
 const encode=c=>String.fromCharCode(256+E.SUITS.indexOf(c.s)*13+(c.r-2)+(c.id.endsWith('@2')?52:0));
 return g.turn+':'+g.direction+':'+zones.map(z=>z.map(encode).join('')).join('|');
}
function repeat(g){if(g.phase!=='play')return;const k=positionKey(g);g.seen[k]=(g.seen[k]||0)+1;if(g.seen[k]>=5){g.phase='done';emit(g,'Stalemate. The position repeated five times.');}}
function finish(g,i){
 if(total(g.players[i])===0&&live(g,i)){
  g.finished.push(i);if(g.winner===null)g.winner=i;
  if(g.finished.length===g.players.length-1){g.phase='done';g.loser=g.players.findIndex((p,j)=>live(g,j));const loser=g.players[g.loser];loser.losses=(loser.losses||0)+1;g.last+=' '+g.players[g.loser].name+' is the shithead.';g.events[g.events.length-1]=g.last}
  else{g.last+=' '+g.players[i].name+' is out!';g.events[g.events.length-1]=g.last;if(g.turn===i)g.turn=next(g,i)}
 }
 repeat(g)
}
function canFailUp(g,i){return g.phase==='play'&&g.turn===i&&live(g,i)&&g.pile.length>0&&zone(g,i)==='up'&&E.configOf(g).faceUpPickup&&options(g,i).length===0}
function canPickup(g,i){return g.phase==='play'&&g.turn===i&&g.pile.length>0&&live(g,i)&&zone(g,i)!=='down'&&!canFailUp(g,i)&&(!E.configOf(g).forcedPickup||options(g,i).length===0)}
function failUp(g,i,ids){if(!canFailUp(g,i))return false;const p=g.players[i],cs=E.matchingCards(p.up,ids);if(!cs)return false;p.up=p.up.filter(x=>!cs.includes(x));return pick(g,i,cs,true)}
function pick(g,i,extra=[],faceUp=false,blindIndex=null){
 if(g.phase!=='play'||g.turn!==i||!live(g,i)||(!extra.length&&!canPickup(g,i)))return false;
 const n=g.pile.length+extra.length,picked=g.pile.slice(-5);g.players[i].hand.push(...g.pile,...extra);sort(g.players[i].hand);g.pile=[];g.turn=next(g,i);g.moves++;emit(g,g.players[i].name+(extra.length?(faceUp?' couldn’t play '+extra.map(c=>E.label(c.r)+c.s).join(' '):' couldn’t play a face-down card')+' and picked up ':' picked up ')+n+' card'+(n===1?'':'s')+'.',{kind:'pickup',player:i,cards:picked,extra:extra.slice(),count:n,faceUp,blindIndex});repeat(g);return true
}
function play(g,i,ids){
 if(!canPlay(g,i,ids))return false;
 const z=zone(g,i),p=g.players[i],cs=ids.map(id=>p[z].find(c=>c.id===id)),r=cs[0].r,four=E.fourOf(g,r,cs.length),config=E.configOf(g),effect=E.metaFor(r,config),opening=g.openingRank!=null,jump=!opening&&g.turn!==i;
 if(opening){g.openingRank=null;g.turn=i}
 const blindIndex=z==='down'?p.down.findIndex(c=>c.id===ids[0]):null;
 p[z]=p[z].filter(c=>!ids.includes(c.id));
 if(z==='down'&&!E.legalRank(g,r)&&!E.fourOverride(g,r,1))return pick(g,i,cs,false,blindIndex);
 g.pile.push(...cs);while(g.stock.length&&p.hand.length<dealOf(g).handSize)p.hand.push(g.stock.pop());sort(p.hand);g.moves++;
 if(four||effect.burn){const burned=g.pile.slice(-2),n=g.pile.length;g.burned.push(...g.pile);g.pile=[];g.turn=i;emit(g,p.name+(opening?' opened with ':jump?' jumped in with ':' played ')+cs.map(c=>E.label(c.r)+c.s).join(' ')+' · burned '+n+' card'+(n===1?'':'s')+' · '+(four?'four of a kind':E.label(r))+'.',{kind:'burn',player:i,cards:cs,burned,blindIndex})}
 else{if(effect.reverse)g.direction=-(g.direction||1);g.turn=effect.again?i:effect.skip?skipNext(g,i,cs.length):next(g,i);const hint=E.effectHint(r,config,cs.length);emit(g,p.name+(opening?' opened with ':' played ')+cs.map(c=>E.label(c.r)+c.s).join(' ')+(hint?' · '+hint:'')+'.',{kind:'play',player:i,cards:cs,blindIndex})}
 finish(g,i);return true
}
function configure(g,input){
 if(g.phase!=='setup')return false;
 const c=E.normalizeConfig(input);if(JSON.stringify(c)===JSON.stringify(E.configOf(g)))return false;
 g.config=c;g.rulesRev=(g.rulesRev||0)+1;for(const p of g.players)p.ready=false;
 emit(g,'House rules changed. Everyone must ready again.');return true
}
function action(g,i,a){
 if(!a||!g.players[i])return false;
 const p=g.players[i];
 if(a.type==='swap'&&g.phase==='setup'&&!p.ready){const h=p.hand.findIndex(c=>c.id===a.hand),u=p.up.findIndex(c=>c.id===a.up);if(h<0||u<0)return false;[p.hand[h],p.up[u]]=[p.up[u],p.hand[h]];sort(p.hand);sort(p.up);emit(g,p.name+' swapped starting cards.');return true}
 if(a.type==='ready'&&g.phase==='setup'&&!p.ready){p.ready=true;emit(g,p.name+' is ready.');if(g.players.every(p=>p.ready)){g.phase='countdown';g.countdownUntil=Date.now()+3000;g.turn=-1;g.openingRank=null;g.playToken=null;emit(g,'Everyone is ready. Countdown starts.');}return true}
 if(a.type==='pickup')return pick(g,i);
 if(a.type==='failedUp')return failUp(g,i,a.ids??a.id);
 if(a.type==='blind'&&zone(g,i)==='down'&&Number.isInteger(a.index)&&p.down[a.index])return play(g,i,[p.down[a.index].id]);
 if(a.type==='play'&&zone(g,i)!=='down')return play(g,i,a.ids);
 return false
}
function begin(g,now=Date.now()){
 if(g.phase!=='countdown'||now<g.countdownUntil)return false;
 g.phase='play';g.countdownUntil=null;g.playToken=globalThis.crypto?.randomUUID?.()||String(now)+'-'+rand();
 g.openingRank=E.configOf(g).lowestOpens?E.openingRank(g.players):null;g.turn=g.openingRank==null?0:-1;
 emit(g,g.openingRank==null?g.players[0].name+' starts.':'First to play a '+E.label(g.openingRank)+' starts.');repeat(g);return true
}
// A command queued before the countdown ends never has the new play token.
// Reject stale opening commands rather than treating them as jump-ins.
function remoteAction(g,i,m){
 const a=m?.action;if(!a||g.phase==='countdown')return false;
 if(g.phase==='setup'&&['ready','swap'].includes(a.type)&&(m.rulesRev||0)!==(g.rulesRev||0))return false;
 if(g.phase==='play'&&g.playToken&&m.playToken!==g.playToken)return false;
 if(a.type==='play'&&g.phase==='play'){
  if(g.openingRank!=null)return m.opening===true&&m.rev===g.rev&&action(g,i,a);
  if(m.opening)return false;
 }
 if(m.rev===g.rev||g.phase==='setup'&&['ready','swap'].includes(a.type))return action(g,i,a);
 if(a.type==='play'&&g.phase==='play'&&g.openingRank==null&&g.turn!==i&&canPlay(g,i,a.ids))return action(g,i,a);
 return false
}
function nextRound(g,rng=rand,input=E.configOf(g),deal=dealOf(g)){if(g.phase!=='done'||!fitsDeal(deal,g.players.length))return null;return create(g.players.map(p=>p.name),rng,input,g.players.map(p=>p.losses||0),deal)}
function view(g,i){
 const spectator=i==null,p=spectator?null:g.players[i],z=spectator?null:zone(g,i),opts=spectator?[]:options(g,i);
 // The failed blind card joins only its owner's private hand. Other seats
 // receive the public pile + count, but never the rank, suit or card ID.
 const move=g.lastMove;
 const lastMove=move?.kind==='pickup'&&!move.faceUp&&move.extra?.length&&move.player!==i?{...move,extra:[]}:move;
 return {deal:dealOf(g),phase:g.phase,rev:g.rev,rulesRev:g.rulesRev||0,turn:g.turn,countdownUntil:g.phase==='countdown'?g.countdownUntil:null,playToken:!spectator&&g.phase==='play'?g.playToken??null:null,config:E.configOf(g),direction:g.direction||1,openingRank:g.openingRank??null,openingRelay:!!g.openingRelay,me:i,spectator,stock:g.stock.length,burned:g.burned.length,burnedCards:g.burned.slice(-2),pile:g.pile.slice(-2),pileCount:g.pile.length,constraint:E.constraint(g),last:g.last,lastMove,finished:g.finished,loser:g.loser,winner:g.winner,players:g.players.map((p,j)=>({name:p.name,losses:p.losses||0,handCount:p.hand.length,up:p.up,downCount:p.down.length,...(g.phase==='done'?{revealedDown:p.down.slice()}:{}),ready:p.ready,total:total(p),out:!live(g,j)})),hand:spectator?[]:p.hand.slice(),zone:z,options:opts,burnIds:spectator||z==='down'?[]:E.burnableCards(g,cards(g,i),opts),minPlay:opts.map(ids=>{for(let n=1;n<=ids.length;n++)if(canPlay(g,i,ids.slice(0,n)))return n;return ids.length}),canPickup:!spectator&&canPickup(g,i),canFailUp:!spectator&&canFailUp(g,i),canBlind:!spectator&&g.phase==='play'&&g.turn===i&&z==='down'&&live(g,i),events:g.events}
}
root.RoomGame={MAX_PLAYERS,DEFAULT_DEAL,validDeal,dealOf,dealStats,fitsDeal,create,nextRound,configure,canPlay,action,begin,remoteAction,view,options,zone};
if(typeof module!=='undefined')module.exports=root.RoomGame;
})(globalThis);
