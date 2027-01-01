'use strict';
const E=Shithead,$=id=>document.getElementById(id);
let settings=RuleConfig.load();
let game,selected=[],swapChoice=null,timer=null,scored=false,burnIds=new Set();
let motionNodes=[],motionTimers=[],motionHidden=[];
let scores={wins:0,losses:0};try{scores=JSON.parse(localStorage.getItem('shithead-score')||'{"wins":0,"losses":0}')}catch{}
function makeCard(c,{small=false,selected=false,dim=false,action=null,back=false,burn=false}={}){
const el=document.createElement(action?'button':'div');
el.className=(back?'card-back':'card')+(small?' small':'')+(action?' selectable':'')+(selected?' selected':'')+(dim?' dim':'')+(burn?' burn-ready':'');
if(c)el.dataset.cardId=c.id;
if(action){el.type='button';el.addEventListener('click',action);}
if(back){const suit=document.createElement('span');suit.textContent='♠';el.appendChild(suit);if(action)el.setAttribute('aria-label','Play blind card');return el;}
if(['♥','♦'].includes(c.s))el.classList.add('red');el.setAttribute('aria-label',E.label(c.r)+c.s+(E.special(c.r,settings)?', '+E.special(c.r,settings):'')+(burn?', can burn pile':''));if(action)el.setAttribute('aria-pressed',String(selected));
el.innerHTML='<span class="corner">'+E.label(c.r)+'<span>'+c.s+'</span></span><span class="suit">'+c.s+'</span><span class="corner bottom">'+E.label(c.r)+'<span>'+c.s+'</span></span>';return el;
}
function select(c){
if(game.phase==='setup'){if(swapChoice?.zone==='up'){E.swap(game,c.id,swapChoice.id);swapChoice=null}else swapChoice=swapChoice?.id===c.id?null:{zone:'hand',id:c.id};render();return}
if(game.phase!=='play')return;
const z=E.zone(game,0);if(z==='down'){if(E.canPlay(game,0,[c.id]))commit([c.id]);return;}
if(selected.includes(c.id))selected=selected.filter(x=>x!==c.id);
else{const first=E.cards(game,0).find(x=>x.id===selected[0]);const next=first&&first.r!==c.r?[c.id]:[...selected,c.id];if(game.turn!==0&&game.openingRank==null&&!E.options(game,0).some(group=>next.every(id=>group.includes(id))))return;selected=next}
render();
}
function selectUp(c){if(game.phase==='setup'){if(swapChoice?.zone==='hand'){E.swap(game,swapChoice.id,c.id);swapChoice=null}else swapChoice=swapChoice?.id===c.id?null:{zone:'up',id:c.id};render();return}select(c)}
function tableCards(i,container){
const p=game.players[i],z=E.zone(game,i);container.replaceChildren();
const revealed=game.phase==='done'&&p.down.length>0;
container.classList.toggle('round-revealed',revealed);
if(revealed){
 for(const c of [...p.up,...p.down]){const n=makeCard(c,{small:true});if(p.down.includes(c))n.classList.add('revealed-down');container.append(n)}
 return;
}
const n=Math.max(p.up.length,p.down.length);
for(let j=0;j<n;j++){const el=document.createElement('div');el.className='table-stack'+(p.down[j]?' has-back':'');
if(p.down[j]){const back=makeCard(p.down[j],{small:true,back:true,action:i===0&&z==='down'&&game.turn===0&&game.phase==='play'?()=>select(p.down[j]):null});back.dataset.blind=j;el.appendChild(back)}
if(p.up[j]){const c=p.up[j];const can=i===0&&(game.phase==='setup'||(game.phase==='play'&&z==='up'));el.appendChild(makeCard(c,{small:true,selected:selected.includes(c.id)||swapChoice?.id===c.id,dim:can&&game.phase==='play'&&!canSelect(c),action:can?()=>selectUp(c):null,burn:can&&burnIds.has(c.id)}))}
container.appendChild(el)}
if(!n){const e=document.createElement('span');e.className='hand-empty';e.textContent='Table cleared';container.appendChild(e)}
}
function showEndReveals(){
 const box=$('endReveals');box.replaceChildren();
 for(const [i,p] of game.players.entries()){
  if(!p.down.length)continue;
  const row=document.createElement('div'),label=document.createElement('div'),cards=document.createElement('div');
  row.className='end-reveal-row';label.className='end-reveal-label';label.textContent=(i===0?'Your':'Opponent’s')+' face-down cards';
  cards.className='end-reveal-cards';cards.append(...p.down.map(c=>makeCard(c,{small:true})));row.append(label,cards);box.append(row);
 }
 box.hidden=!box.children.length;
}
function canSelect(c){if(game.phase==='setup'||E.canFailUp(game,0))return true;const opts=E.options(game,0);return opts.some(ids=>ids.includes(c.id));}
function render(){
const p=game.players[0],op=game.players[1],z=E.zone(game,0),phase=game.phase;const options=E.options(game,0);burnIds=new Set(z==='down'?[]:E.burnableCards(game,E.cards(game,0),options));$('configBtn').hidden=phase!=='setup';
$('wins').textContent=scores.wins;$('losses').textContent=scores.losses;TableUI.updateStock(game.stock.length);$('burnCount').textContent=game.burned.length;
$('burnPile').classList.toggle('active',game.burned.length>0);$('burnCards').replaceChildren(...game.burned.slice(-2).map(c=>makeCard(c)));
$('opText').textContent=op.hand.length+' in hand · '+E.total(op)+' left';$('myText').textContent=p.hand.length+' in hand · '+E.total(p)+' left';
$('opHand').replaceChildren();for(let i=0;i<Math.min(12,op.hand.length);i++)$('opHand').appendChild(makeCard(null,{back:true}));
tableCards(1,$('opUp'));tableCards(0,$('myUp'));$('pile').replaceChildren();
if(game.pile.length){for(const c of game.pile.slice(-2))$('pile').appendChild(makeCard(c));}else $('pile').textContent='—';
$('pileCount').textContent=game.pile.length+' IN PILE';
$('hand').replaceChildren();$('hand').classList.toggle('many',p.hand.length>4);$('handLabel').textContent=z==='up'&&phase==='play'?'FACE-UP PHASE':z==='down'&&phase==='play'?'BLIND PHASE':'YOUR HAND';$('selectCount').textContent=selected.length?selected.length+' SELECTED':'';
for(const c of p.hand)$('hand').appendChild(makeCard(c,{selected:selected.includes(c.id)||swapChoice?.id===c.id,dim:phase==='play'&&!canSelect(c),action:['setup','play'].includes(phase)?()=>select(c):null,burn:z==='hand'&&burnIds.has(c.id)}));
if(!p.hand.length){const e=document.createElement('div');e.className='hand-empty';e.textContent=z==='up'?(E.canFailUp(game,0)?'No cards in hand':'Play one or more face-up cards.'):z==='down'?'Tap a face-down card to reveal it.':'No cards in hand';$('hand').appendChild(e)}
const valid=E.canPlay(game,0,selected);
TableUI.rehidePickup();TableUI.update({phase,countdownUntil:game.countdownUntil,openingRank:game.openingRank,swap:!!swapChoice,turn:game.turn===0,rule:E.constraint(game),valid,selection:selected.length,canPick:E.canPickUp(game,0),canFailUp:E.canFailUp(game,0),pileCount:game.pile.length,canBlind:z==='down',canJump:options.length>0,otherName:'Opponent',doneStatus:game.winner==='draw'?'Stalemate':game.winner===0?'You win':'Round complete'});
if($('logDialog').open)renderLog();
if(phase==='done'&&!scored){scored=true;if(game.winner!=='draw')scores[game.winner===0?'wins':'losses']++;try{localStorage.setItem('shithead-score',JSON.stringify(scores))}catch{}$('wins').textContent=scores.wins;$('losses').textContent=scores.losses;$('endTitle').textContent=game.winner==='draw'?'Stalemate.':game.winner===0?'You win.':'You’re the shithead.';$('endSymbol').textContent=game.winner===0?'♠':'♣';$('endText').textContent='You burned '+game.burns[0]+' pile'+(game.burns[0]===1?'':'s')+' in '+game.moves+' moves.';showEndReveals();if(!$('endDialog').open){const ended=game;if(game.lastBlind&&!game.lastBlind.failed)later(()=>{if(game===ended&&!$('endDialog').open)$('endDialog').showModal()},1250);else $('endDialog').showModal();}}
}
// Only the visual layer moves: the game state and controls update immediately.
const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
function clearMotion(){
 TableUI.clearPickupMotion();TableUI.clearBlindMotion(); for(const t of motionTimers)clearTimeout(t);
 for(const el of motionNodes){el.getAnimations().forEach(a=>a.cancel());el.remove()}
 for(const el of motionHidden)el.style.visibility='';
 motionNodes=[];motionTimers=[];motionHidden=[];
}
function cardRect(id){
 const el=Array.from(document.querySelectorAll('#hand [data-card-id], #myUp [data-card-id]')).find(el=>el.dataset.cardId===id);
 return el?.getBoundingClientRect();
}
function ghost(c,rect,layer=80){
 const el=makeCard(c);el.classList.add('motion-card');el.setAttribute('aria-hidden','true');
 Object.assign(el.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',zIndex:layer});
 document.body.appendChild(el);motionNodes.push(el);return el;
}
function discardGhost(el){el.remove();motionNodes=motionNodes.filter(n=>n!==el)}
function later(fn,ms){motionTimers.push(setTimeout(fn,ms))}
function playMotion(played,from,pastPile,burned,delay=0){
 if(reducedMotion()||(!played.length&&!burned.length))return;
 const target=$('pile').getBoundingClientRect(),burnTarget=$('burnPile').getBoundingClientRect();
 const end={left:target.left,top:target.top,width:target.width,height:target.height};
 const duration=230,flight=delay+(played.length?duration+Math.max(0,played.length-1)*22:0);
 // Keep the previous top card visible until a burn begins.
 if(burned.length&&played.length&&pastPile.length){
   const old=ghost(pastPile.at(-1),end,79);later(()=>discardGhost(old),flight);
 }
 for(const [index,c] of played.entries()){
   const origin=from[index];if(!origin)continue;
   const el=ghost(c,origin,81+index);if(delay)el.style.opacity=0;
   const dx=end.left-origin.left,dy=end.top-origin.top;
   const anim=el.animate([
     {transform:'translate(0,0) scale(1)',opacity:1},
     {transform:'translate('+dx+'px,'+dy+'px) scale('+end.width/origin.width+','+end.height/origin.height+')',opacity:1}
   ],{duration,delay:delay+index*22,easing:'cubic-bezier(.2,.72,.25,1)',fill:delay?'forwards':'both'});
   const actual=Array.from($('pile').children).find(n=>n.dataset.cardId===c.id);
   if(actual){actual.style.visibility='hidden';motionHidden.push(actual)}
   anim.onfinish=()=>{if(actual)actual.style.visibility='';discardGhost(el)};
 }
 if(burned.length){
   later(()=>{
     // A quiet sweep of the top cards into the burned-card well.
     const dx=burnTarget.left-end.left,dy=burnTarget.top-end.top;
     burned.slice(-2).forEach((c,i,a)=>{
       const el=ghost(c,end,81+i),tilt=i<a.length-1?-7:0;
       const anim=el.animate([
         {transform:'rotate('+tilt+'deg) scale(1)',opacity:1},
         {transform:'translate('+(dx*.6)+'px,'+(dy-9)+'px) scale(.85) rotate('+(-tilt-4)+'deg)',opacity:.85,offset:.55},
         {transform:'translate('+dx+'px,'+dy+'px) scale(.36) rotate(0deg)',opacity:0}
       ],{duration:245,easing:'cubic-bezier(.4,0,.6,1)',fill:'both'});
       anim.onfinish=()=>discardGhost(el);
     });
     $('burnPile').classList.remove('burn-flash');void $('burnPile').offsetWidth;$('burnPile').classList.add('burn-flash');
   },flight);
 }
}
function capturePickup(i){
 const from=new Map();
 const scope=i===0?'#myUp':'#opUp',blindOrigins=new Map();
 for(const el of document.querySelectorAll(scope+' [data-blind]'))blindOrigins.set(Number(el.dataset.blind),el.getBoundingClientRect());
 for(const el of document.querySelectorAll(scope+' [data-card-id]'))from.set(el.dataset.cardId,el.getBoundingClientRect());
 return {origin:$('pile').getBoundingClientRect(),extraOrigins:from,blindOrigins,oldHand:new Set(game.players[i].hand.map(c=>c.id)),oldCount:game.players[i].hand.length};
}
function animatePickup(i,before){
 const move=game.lastPickup;if(!move||move.player!==i)return;
 const destination=i===0?$('hand'):$('opHand'),mine=i===0;
 const hide=mine?[...$('hand').querySelectorAll('[data-card-id]')].filter(e=>!before.oldHand.has(e.dataset.cardId)):[...destination.children].slice(Math.min(before.oldCount,12));
 const blindOrigin=move.blindIndex==null?null:before.blindOrigins.get(move.blindIndex);
 const delay=blindOrigin&&mine?TableUI.blindFlip({c:move.extra[0],origin:blindOrigin,makeCard:c=>makeCard(c),makeBack:()=>makeCard(null,{back:true})}):0;
 const visibleMove=blindOrigin&&!mine?{...move,extra:[]}:move;
 TableUI.pickupMotion({move:visibleMove,origin:before.origin,destination:destination.getBoundingClientRect(),extraOrigins:before.extraOrigins,blindOrigin,delay,makeCard:c=>makeCard(c),makeBack:()=>makeCard(null,{back:true}),mine,hide});
}
function performBot(){
 clearMotion();const before=game.burned.length,pastPile=[...game.pile],pickup=capturePickup(1),moves=game.moves;selected=[];
 E.bot(game);if(game.moves!==moves)GameSound.play(game.lastPickup?'pickup':game.burned.length>before?'burn':'play');render();if(game.moves!==moves&&game.lastPickup)animatePickup(1,pickup);else if(game.moves!==moves&&game.lastBlind){const b=game.lastBlind,o=pickup.blindOrigins.get(b.index),delay=TableUI.blindFlip({c:b.card,origin:o,makeCard:c=>makeCard(c),makeBack:()=>makeCard(null,{back:true})});playMotion([b.card],[o],pastPile,game.burned.slice(before),delay)}else playMotion([],[],pastPile,game.burned.slice(before));schedule();
}
function schedule(){clearTimeout(timer);if(game.phase==='countdown'){const round=game;timer=setTimeout(()=>{if(game!==round)return;if(E.begin(game)){selected=[];swapChoice=null;render()}schedule()},Math.max(0,game.countdownUntil-Date.now()));return}if(game.phase!=='play')return;
if(game.openingRank!=null){if(E.options(game,1).length)timer=setTimeout(performBot,E.options(game,0).length?2300:1300);return}
if(game.turn===1){timer=setTimeout(performBot,1550)}
else if(E.options(game,1).length){timer=setTimeout(()=>{if(game.phase==='play'&&game.turn===0)performBot()},1150)}
}
function commit(ids){
 const played=ids.map(id=>E.cards(game,0).find(c=>c.id===id)).filter(Boolean);
 const from=played.map(c=>cardRect(c.id)),before=game.burned.length,pastPile=[...game.pile],pickup=capturePickup(0);
 if(E.play(game,0,ids)){
 clearMotion();selected=[];GameSound.play(game.lastPickup?'pickup':game.burned.length>before?'burn':'play');render();
 const burned=game.burned.slice(before);
 // A failed blind card is picked up rather than played onto the pile.
 if(game.lastPickup)animatePickup(0,pickup);else if(burned.length||played.every(c=>game.pile.some(x=>x.id===c.id))){const b=game.lastBlind,delay=b?TableUI.blindFlip({c:b.card,origin:from[0],makeCard:c=>makeCard(c),makeBack:()=>makeCard(null,{back:true})}):0;playMotion(played,from,pastPile,burned,delay)}
 schedule();
 }
}
function fresh(){clearTimeout(timer);clearMotion();if($('endDialog').open)$('endDialog').close();game=E.create(Math.random,settings);selected=[];swapChoice=null;scored=false;render()}
$('play').addEventListener('click',()=>{switch($('play').dataset.action){
 case 'start':E.start(game);selected=[];swapChoice=null;render();schedule();break;
 case 'again':fresh();break;
 case 'pickup':{const before=capturePickup(0);if(E.pickUp(game,0)){GameSound.play('pickup');clearMotion();selected=[];render();animatePickup(0,before);schedule()}break}
 case 'failedUp':{const before=capturePickup(0);if(E.failUp(game,0,selected)){GameSound.play('pickup');clearMotion();selected=[];render();animatePickup(0,before);schedule()}break}
 case 'jump':if(game.phase==='play'&&game.openingRank==null&&game.turn!==0)TableUI.chooseJump(E.options(game,0),selected,ids=>{if(game.phase==='play'&&game.openingRank==null&&game.turn!==0&&E.canPlay(game,0,ids))commit(ids)});break;
 case 'play':commit(selected);break;
}});
$('newBtn').addEventListener('click',()=>{if(!['play','countdown'].includes(game.phase)||confirm('Start a new round?'))fresh()});
function renderLog(){const log=$('logList');log.replaceChildren();for(const s of [...game.events].reverse()){log.append(TableUI.logEntry(s))}if(!game.events.length)log.textContent='The round hasn’t started.';}
TableUI.wireDrawer('logDialog','logBtn',renderLog);$('again').addEventListener('click',fresh);for(const b of document.querySelectorAll('[data-close]'))b.addEventListener('click',()=>$(b.dataset.close).close());
TableUI.wireMenu();RuleConfig.wire({get:()=>settings,canEdit:()=>game?.phase==='setup',onSave:c=>{settings=c;E.configure(game,c);selected=[];swapChoice=null;render()}});fresh();
