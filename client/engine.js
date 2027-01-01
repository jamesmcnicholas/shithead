(function(root){
'use strict';
const SUITS=['♠','♥','♣','♦'],RANKS=[2,3,4,5,6,7,8,9,10,11,12,13,14];
const label=r=>({11:'J',12:'Q',13:'K',14:'A'}[r]||String(r));
const RULES={
 normal:{name:'Normal',desc:'Equal to or above the current limit.'},
 reset:{name:'Reset to 2',desc:'Always playable. Sets the limit to 2.',any:true},
 invisible:{name:'Invisible',desc:'Always playable. Keeps the previous visible card’s limit.',any:true,glass:true},
 burn:{name:'Burn & play again',desc:'Always playable. Clears the pile and gives you another turn.',any:true,burn:true},
 burnRank:{name:'Burn (normal rank)',desc:'Clears the pile and gives you another turn, but must be legal normally.',burn:true},
 low:{name:'Next card ≤ this rank',desc:'Must be legal normally. Next ordinary card must be equal or lower.'},
 lowStrict:{name:'Next card < this rank',desc:'Must be legal normally. Next ordinary card must be strictly lower.'},
 match:{name:'Next card matches rank',desc:'Must be legal normally. Next ordinary card must match.'},
 skip:{name:'Skip next player',desc:'Must be legal normally. Skips one active player per card played, unless the pile burns.',skip:true},
 skipGlass:{name:'Invisible + skip',desc:'Always playable. Keeps the previous limit and skips one active player per card played, unless the pile burns.',any:true,glass:true,skip:true},
 reverse:{name:'Reverse turn order',desc:'Must be legal normally. Reverses the direction of turns.',reverse:true},
 reverseGlass:{name:'Invisible + reverse',desc:'Always playable. Keeps the previous limit and reverses turn order.',any:true,glass:true,reverse:true},
 again:{name:'Play again',desc:'Must be legal normally. Keeps the pile and gives you another turn.',again:true}
};
const DEFAULT_CONFIG=Object.freeze({ranks:Object.freeze(Object.fromEntries(RANKS.map(r=>[r,({2:'reset',3:'invisible',7:'low',10:'burn'})[r]||'normal']))),fourBurn:true,jumpIn:true,forcedPickup:true,faceUpPickup:true,lowestOpens:true});
const FLAGS=['fourBurn','jumpIn','forcedPickup','faceUpPickup','lowestOpens'];
function normalizeConfig(input){const c={ranks:{}};for(const r of RANKS){const v=input?.ranks?.[r];c.ranks[r]=typeof v==='string'&&Object.hasOwn(RULES,v)?v:DEFAULT_CONFIG.ranks[r]}for(const k of FLAGS)c[k]=typeof input?.[k]==='boolean'?input[k]:DEFAULT_CONFIG[k];if(!c.fourBurn)c.jumpIn=false;return c}
const configOf=g=>g.config||DEFAULT_CONFIG;
const ruleFor=(r,config=DEFAULT_CONFIG)=>config.ranks?.[r]||DEFAULT_CONFIG.ranks[r];
const metaFor=(r,config)=>RULES[ruleFor(r,config)]||RULES.normal;
const special=(r,config)=>ruleFor(r,config)==='normal'?'':metaFor(r,config).name;
const effectHint=(r,config,count=1)=>{const k=ruleFor(r,config);return k==='normal'?'':k==='low'?label(r)+' or lower':k==='lowStrict'?'Below '+label(r):k==='match'?'Match '+label(r):metaFor(r,config).skip?(k==='skipGlass'?'Invisible · ':'')+'skip '+count+' player'+(count===1?'':'s'):metaFor(r,config).name.toLowerCase()};
const deck=(count=1)=>Array.from({length:count},(_,d)=>SUITS.flatMap(s=>RANKS.map(r=>({id:r+s+(d?'@'+(d+1):''),r,s})))).flat();
function shuffle(a,rng=Math.random){a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
const sort=a=>a.sort((a,b)=>a.r-b.r||SUITS.indexOf(a.s)-SUITS.indexOf(b.s));
const player=()=>({hand:[],up:[],down:[]});
const strength=(c,config)=>{const m=metaFor(c.r,config);return m.burn?20:ruleFor(c.r,config)==='reset'?19:m.glass?18:c.r};
function configure(g,input){if(g.phase!=='setup')return false;g.config=normalizeConfig(input);const cpu=g.players[1],all=[...cpu.hand,...cpu.up].sort((a,b)=>strength(a,g.config)-strength(b,g.config));cpu.hand=sort(all.slice(0,3));cpu.up=sort(all.slice(3));return true}
function create(rng=Math.random,input=DEFAULT_CONFIG){const stock=shuffle(deck(),rng),players=[player(),player()];
for(const zone of ['down','up','hand'])for(let i=0;i<3;i++)for(const p of players)p[zone].push(stock.pop());
for(const p of players){sort(p.hand);sort(p.up)}
const g={players,stock,pile:[],burned:[],turn:0,direction:1,phase:'setup',winner:null,events:[],last:'Swap cards or start the game.',burns:[0,0],moves:0,seen:{}};configure(g,input);return g}
const emit=(g,s)=>{g.last=s;g.events.push(s);if(g.events.length>80)g.events.shift()};
const name=i=>i===0?'You':'Opponent';
function effectiveCard(pile,config=DEFAULT_CONFIG){for(let i=pile.length-1;i>=0;i--)if(!metaFor(pile[i].r,config).glass)return pile[i];return null}
function effective(pile,config=DEFAULT_CONFIG){const c=effectiveCard(pile,config);return c?(ruleFor(c.r,config)==='reset'?2:c.r):null}
function run(pile,r){let n=0;for(let i=pile.length-1;i>=0&&pile[i].r===r;i--)n++;return n}
const zone=(g,i)=>{const p=g.players[i];return p.hand.length||g.stock.length?'hand':p.up.length?'up':'down'};
const cards=(g,i)=>g.players[i][zone(g,i)];
const total=p=>p.hand.length+p.up.length+p.down.length;
const openingRank=players=>[4,5,6,7,8,9,10,11,12,13,14,2,3].find(r=>players.some(p=>p.hand.some(c=>c.r===r)))??null;
function legalRank(g,r){const config=configOf(g),c=effectiveCard(g.pile,config);if(metaFor(r,config).any||!c)return true;const k=ruleFor(c.r,config),v=effective(g.pile,config);return k==='low'?r<=v:k==='lowStrict'?r<v:k==='match'?r===v:r>=v}
const fourOf=(g,r,n)=>configOf(g).fourBurn&&run(g.pile,r)+n>=4;
// A jump-in may complete a matching run already on the pile, never start
// a burn with four (or more) cards from the player's own hand.
const fourOverride=(g,r,n)=>configOf(g).jumpIn&&n>0&&n<4&&run(g.pile,r)>0&&fourOf(g,r,n);
// With two decks a player may hold more than three of the same rank. Offer
// the valid three-card subsets when the whole group is not playable.
function playGroups(cs,canPlayIds){
 const groups={};for(const c of cs)(groups[c.r]??=[]).push(c.id);
 return Object.values(groups).flatMap(ids=>{
  if(canPlayIds(ids))return [ids];
  if(ids.length<4)return [];
  const result=[];
  for(let a=0;a<ids.length-2;a++)for(let b=a+1;b<ids.length-1;b++)for(let c=b+1;c<ids.length;c++){
   const subset=[ids[a],ids[b],ids[c]];if(canPlayIds(subset))result.push(subset);
  }
  return result;
 });
}
// Cards from a legal group that would burn. Supply only the active, visible
// hand/table zone; never use this to hint the contents of face-down cards.
function burnableCards(g,pool,groups){
 if(g.phase!=='play')return [];
 const config=configOf(g),byId=new Map(pool.map(c=>[c.id,c])),ids=new Set();
 for(const group of groups){
  const c=byId.get(group[0]);if(!c)continue;
  if(metaFor(c.r,config).burn||fourOf(g,c.r,group.length))for(const id of group)ids.add(id);
 }
 return [...ids];
}
function canPlay(g,i,ids){
if(g.phase!=='play'||g.winner!==null||!ids.length||new Set(ids).size!==ids.length)return false;
const z=zone(g,i),cs=ids.map(id=>cards(g,i).find(c=>c.id===id));
if(cs.some(c=>!c))return false;
if(g.openingRank!=null)return z==='hand'&&cs.every(c=>c.r===g.openingRank);
if(z==='down')return g.turn===i&&cs.length===1;
const r=cs[0].r;if(!cs.every(c=>c.r===r))return false;
return fourOverride(g,r,cs.length)||(i===g.turn&&legalRank(g,r));
}
function refill(g,i){const p=g.players[i];while(g.stock.length&&p.hand.length<3)p.hand.push(g.stock.pop());sort(p.hand)}
function finish(g,i){if(total(g.players[i])===0){g.winner=i;g.phase='done';emit(g,i===0?'You are out. You win!':'Opponent is out. You lose.');return true}return false}
function swap(g,a,b){if(g.phase!=='setup')return false;const p=g.players[0],h=p.hand.findIndex(c=>c.id===a),u=p.up.findIndex(c=>c.id===b);if(h<0||u<0)return false;[p.hand[h],p.up[u]]=[p.up[u],p.hand[h]];sort(p.hand);sort(p.up);return true}
function repeatCheck(g){if(!g.seen||g.phase!=='play')return;const key=JSON.stringify([g.turn,g.direction,g.stock.map(c=>c.id),g.pile.map(c=>c.id),...g.players.flatMap(p=>[p.hand.map(c=>c.id),p.up.map(c=>c.id),p.down.map(c=>c.id)])]);g.seen[key]=(g.seen[key]||0)+1;if(g.seen[key]>=5){g.winner='draw';g.phase='done';emit(g,'Stalemate. The position has repeated five times.')}}
function start(g){if(g.phase!=='setup')return false;g.phase='countdown';g.countdownUntil=Date.now()+3000;g.turn=-1;g.openingRank=null;emit(g,'Get ready.');return true}
function begin(g,now=Date.now()){if(g.phase!=='countdown'||now<g.countdownUntil)return false;g.phase='play';g.countdownUntil=null;g.openingRank=configOf(g).lowestOpens?openingRank(g.players):null;g.turn=g.openingRank==null?0:-1;emit(g,g.openingRank==null?'Your turn. Play any rank.':'First to play a '+label(g.openingRank)+' starts.');repeatCheck(g);return true}
function canFailUp(g,i){return g.phase==='play'&&g.turn===i&&g.pile.length>0&&zone(g,i)==='up'&&configOf(g).faceUpPickup&&options(g,i).length===0}
function canPickUp(g,i){return g.phase==='play'&&g.turn===i&&g.pile.length>0&&zone(g,i)!=='down'&&!canFailUp(g,i)&&(!configOf(g).forcedPickup||options(g,i).length===0)}
// Accept a nonempty set of distinct table cards all of the same rank.
function matchingCards(pool,ids){if(typeof ids==='string')ids=[ids];if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)return null;const cs=ids.map(id=>pool.find(c=>c.id===id));return cs.every(c=>c&&c.r===cs[0]?.r)?cs:null}
function failUp(g,i,ids){if(!canFailUp(g,i))return false;const p=g.players[i],cs=matchingCards(p.up,ids);if(!cs)return false;p.up=p.up.filter(x=>!cs.includes(x));return pickUp(g,i,cs,true)}
function pickUp(g,i,extra=[],faceUp=false,blindIndex=null){if(g.phase!=='play'||g.turn!==i||(!extra.length&&!canPickUp(g,i)))return false;const n=g.pile.length+extra.length;g.lastPickup={player:i,cards:g.pile.slice(-5),extra:extra.slice(),count:n,faceUp,blindIndex};g.lastBlind=blindIndex==null?null:{player:i,index:blindIndex,card:extra[0],failed:true};g.players[i].hand.push(...g.pile,...extra);sort(g.players[i].hand);g.pile=[];g.turn=1-i;g.moves++;emit(g,name(i)+(extra.length?(faceUp?' couldn’t play '+extra.map(c=>label(c.r)+c.s).join(' '):' couldn’t play a face-down card')+' and picked':' picked')+' up '+n+' card'+(n===1?'':'s')+'.');repeatCheck(g);return true}
function play(g,i,ids){
if(!canPlay(g,i,ids))return false;
g.lastPickup=null;g.lastBlind=null;
const z=zone(g,i),p=g.players[i],cs=ids.map(id=>p[z].find(c=>c.id===id)),r=cs[0].r;
const opening=g.openingRank!=null;const jump=!opening&&g.turn!==i;if(opening){g.openingRank=null;g.turn=i}
const blindIndex=z==='down'?p.down.findIndex(c=>c.id===ids[0]):null;
if(blindIndex!=null)g.lastBlind={player:i,index:blindIndex,card:cs[0],failed:false};
p[z]=p[z].filter(c=>!ids.includes(c.id));
if(z==='down'&&!legalRank(g,r)&&!fourOverride(g,r,1)){
return pickUp(g,i,cs,false,blindIndex);
}
const config=configOf(g),effect=metaFor(r,config),four=fourOf(g,r,cs.length);
g.pile.push(...cs);refill(g,i);g.moves++;
if(four||effect.burn){const n=g.pile.length;g.burned.push(...g.pile);g.pile=[];g.burns[i]++;g.turn=i;
emit(g,name(i)+(opening?' opened with ':jump?' jumped in with ':' played ')+cs.map(c=>label(c.r)+c.s).join(' ')+' · burned '+n+' cards · '+(four?'four of a kind':label(r))+'. '+(i===0?'Go again.':'Opponent goes again.'));
}else{if(effect.reverse)g.direction=-(g.direction||1);g.turn=effect.again?i:effect.skip?(cs.length%2===1?i:1-i):1-i;const hint=effectHint(r,config,cs.length);emit(g,name(i)+(opening?' opened with ':jump?' jumped in with ':' played ')+cs.map(c=>label(c.r)+c.s).join(' ')+(hint?' · '+hint:'')+'.')}
if(!finish(g,i))repeatCheck(g);return true
}
function options(g,i){const cs=cards(g,i);if(zone(g,i)==='down')return g.turn===i&&cs.length?[[cs[0].id]]:[];return playGroups(cs,ids=>canPlay(g,i,ids))}
function bot(g){const opts=options(g,1);if(!opts.length)return g.turn===1?(canFailUp(g,1)?failUp(g,1,cards(g,1).filter(c=>c.r===cards(g,1)[0].r).map(c=>c.id)):pickUp(g,1)):false;
if(zone(g,1)==='down')return play(g,1,opts[0]);
const score=ids=>{const r=cards(g,1).find(c=>c.id===ids[0]).r;
return (fourOf(g,r,ids.length)?-50:0)+strength({r},configOf(g))-ids.length*2.5};
opts.sort((a,b)=>score(a)-score(b));return play(g,1,opts[0])}
function constraint(g){if(g.openingRank!=null)return 'Open with '+label(g.openingRank);const cfg=configOf(g),c=effectiveCard(g.pile,cfg),v=effective(g.pile,cfg);if(v===null)return 'Any card';const k=ruleFor(c.r,cfg);return k==='low'?label(v)+' or lower':k==='lowStrict'?'Below '+label(v):k==='match'?'Match '+label(v):label(v)+' or higher'}
root.Shithead={SUITS,RANKS,RULES,FLAGS,DEFAULT_CONFIG,normalizeConfig,configOf,ruleFor,metaFor,effectHint,fourOf,fourOverride,playGroups,burnableCards,label,special,deck,create,configure,swap,start,begin,effective,run,zone,cards,total,openingRank,legalRank,canPlay,play,pickUp,canPickUp,canFailUp,matchingCards,failUp,options,bot,constraint};
if(typeof module!=='undefined')module.exports=root.Shithead;
})(globalThis);
