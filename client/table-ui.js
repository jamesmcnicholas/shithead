(function(root){
'use strict';
function controls(s){
 const {phase,ready,swap,turn,rule,valid,selection,canPick,pileCount,canBlind,canJump,pending,otherName,out,doneLabel,doneStatus,multiplayer,host}=s;
 const result=(status,label,action=null,active=false)=>({status,label,action,active});
 if(s.spectator){
  const line=phase==='done'?(doneStatus||'Round complete'):phase==='setup'?'Players are preparing':phase==='countdown'?'Round starting':s.openingRank!=null?'First to play a '+({11:'J',12:'Q',13:'K',14:'A'}[s.openingRank]||s.openingRank)+' starts':otherName+'’s turn · '+rule;
  return result(line,'Watching · Next round');
 }
 if(phase==='countdown')return result(multiplayer?'Everyone is ready · Starting shortly':'Starting shortly','Get ready…');
 if(pending)return result('Sending move…','Sending…');
 if(phase==='setup'){
  if(ready)return result('Ready · Waiting for players','Waiting…');
  return result(swap?'Tap the other row to swap':multiplayer?'Swap cards, then tap Ready':'Swap cards or start',multiplayer?'Ready':'Start game',multiplayer?'ready':'start',true);
 }
 if(phase==='done')return result(doneStatus||'Round complete',doneLabel||(multiplayer?'New round':'Play again'),!multiplayer||host?'again':null);
 if(s.openingRank!=null){const rank=({11:'J',12:'Q',13:'K',14:'A'}[s.openingRank]||s.openingRank);const line='First to play a '+rank+' starts';return valid?result(line,'Play '+selection+(selection===1?' card':' cards'),'play',true):s.canJump?result(line,'Select '+rank+'s',null,true):result(line,'Waiting…') }
 if(out)return result('You’re safe · '+otherName+'’s turn','Watching…');
 if(!turn){
  if(valid||canJump)return result('Four of a kind · Burn the pile','JUMP IN','jump',true);
  return result(otherName+'’s turn · '+rule,'Waiting…');
 }
 if(s.canFailUp)return selection>0?result('No legal move · Take '+(selection===1?'this card':'these cards'),'Pick up ('+(pileCount+selection)+')','failedUp',true):result('Choose face-up cards of one rank','Select cards',null,true);
 if(canBlind)return result('Your turn · '+rule,'Tap a face-down card',null,true);
 if(valid)return result('Your turn · '+rule,'Play '+selection+(selection===1?' card':' cards'),'play',true);
 if(canPick)return result((s.canJump?'Select cards or pick up':'No legal move')+' · '+rule,'Pick up ('+pileCount+')','pickup',true);
 return result('Your turn · '+rule,'Select cards',null,true);
}
// Only highlight the actual rule suffix, never words in player names.
function hintParts(status,rule){
 if(!rule||!status.endsWith(' · '+rule))return [{text:status}];
 const m=rule.match(/\b(higher|lower|Below)\b/i);
 if(!m)return [{text:status}];
 const at=status.length-rule.length+m.index;
 return [{text:status.slice(0,at)},{text:m[0],colour:m[0].toLowerCase()==='higher'?'higher':'lower'},{text:status.slice(at+m[0].length)}];
}
function renderHint(status,c,rule){
 status.replaceChildren(...hintParts(c.status,rule).map(part=>{
  if(!part.colour)return document.createTextNode(part.text);
  const span=document.createElement('span');span.className='hint-'+part.colour;span.textContent=part.text;return span;
 }));
}
function update(s){
 const status=document.getElementById('constraint'),button=document.getElementById('play');
 const c=controls(s);renderHint(status,c,s.rule);status.classList.toggle('is-active',c.active);button.textContent=c.label;button.dataset.action=c.action||'';button.disabled=!c.action;
 countdownCue(s.phase==='countdown'?s.countdownUntil:null);turnCue(isOwnTurn(s));button.classList.toggle('jump-action',c.action==='jump');
 if(c.action!=='jump')closeJump();return c
}
function isOwnTurn(s){return s.phase==='play'&&s.openingRank==null&&s.turn&&!s.out}
let countdownNode=null,countdownInterval=null,countdownDeadline=null;
function clearCountdown(){clearInterval(countdownInterval);countdownInterval=null;countdownDeadline=null;countdownNode?.remove();countdownNode=null}
function countdownCue(until){
 if(!Number.isFinite(until)){clearCountdown();return}
 if(countdownDeadline===until&&countdownNode)return;clearCountdown();countdownDeadline=until;
 countdownNode=document.createElement('div');countdownNode.className='countdown-notice';countdownNode.setAttribute('role','status');countdownNode.setAttribute('aria-live','polite');
 const number=document.createElement('strong'),label=document.createElement('span');countdownNode.append(number,label);document.body.append(countdownNode);
 const draw=()=>{const left=Math.max(0,Math.min(3,Math.ceil((until-Date.now())/1000))),value=left?String(left):'…';if(number.textContent!==value){number.textContent=value;label.textContent=left?'GET READY':'STARTING';if(left)root.GameSound?.play('countdown')}}
 draw();countdownInterval=setInterval(draw,80)
}
let wasOwnTurn=false,turnTimer=null,turnNotice=null;
function resetTurnCue(){wasOwnTurn=false;clearTimeout(turnTimer);turnNotice?.remove();turnNotice=null}
function turnCue(own){
 if(!own){resetTurnCue();return}
 if(wasOwnTurn)return;wasOwnTurn=true;root.GameSound?.play('turn');
 turnNotice=document.createElement('div');turnNotice.className='turn-notice';turnNotice.textContent='Your Turn';turnNotice.setAttribute('aria-hidden','true');document.body.append(turnNotice);
 turnTimer=setTimeout(()=>{turnNotice?.remove();turnNotice=null},1000)
}
let blindNodes=[],blindTimers=[];
function clearBlindMotion(){for(const t of blindTimers)clearTimeout(t);for(const n of blindNodes)n.remove();blindNodes=[];blindTimers=[]}
function blindFlip({c,origin,makeCard,makeBack}){
 if(!c||!origin||matchMedia('(prefers-reduced-motion: reduce)').matches)return 0;
 const wrapper=document.createElement('div'),inner=document.createElement('div');wrapper.className='blind-reveal';inner.className='blind-reveal-inner';wrapper.setAttribute('aria-hidden','true');
 Object.assign(wrapper.style,{left:origin.left+'px',top:origin.top+'px',width:origin.width+'px',height:origin.height+'px'});
 const back=makeBack(),face=makeCard(c);back.classList.add('blind-back');face.classList.add('blind-face');inner.append(back,face);wrapper.append(inner);document.body.append(wrapper);blindNodes.push(wrapper);
 inner.animate([{transform:'rotateY(0deg)'},{transform:'rotateY(180deg)'}],{duration:280,easing:'ease-in-out',fill:'forwards'});
 wrapper.animate([{transform:'scale(1)'},{transform:'scale(1.32)',offset:.42},{transform:'scale(1.32)',offset:.82},{transform:'scale(1)'}],{duration:700,easing:'ease-in-out',fill:'forwards'});
 blindTimers.push(setTimeout(()=>{wrapper.remove();blindNodes=blindNodes.filter(n=>n!==wrapper)},700));return 700
}
function clockwiseSeats(count,me){return Array.from({length:Math.max(0,count-1)},(_,i)=>(me+i+1)%count)}
function jumpTarget(options,selected=[]){
 if(selected.length){const match=options.find(ids=>selected.every(id=>ids.includes(id)));if(match)return match}
 return options.length===1?options[0]:null
}
function closeJump(){const d=document.getElementById('jumpDialog');if(d?.open)d.close()}
function chooseJump(options,selected,play){
 if(!options.length)return;
 const ids=jumpTarget(options,selected);if(ids){play(ids.slice());return}
 // Multiple matching subsets can complete the run in a multi-deck game.
 let d=document.getElementById('jumpDialog');
 if(!d){d=document.createElement('dialog');d.id='jumpDialog';document.body.append(d)}
 d.replaceChildren();const head=document.createElement('div');head.className='dialog-head';
 const h=document.createElement('h2');h.textContent='Jump in';const close=document.createElement('button');close.className='icon-button';close.textContent='×';close.setAttribute('aria-label','Close');close.onclick=()=>d.close();head.append(h,close);d.append(head);
 const text=document.createElement('p');text.textContent='Choose which matching cards to burn with.';d.append(text);
 for(const group of options){const b=document.createElement('button');b.className='primary wide jump-option';b.textContent=group.map(id=>id.replace(/^14/,'A').replace(/^13/,'K').replace(/^12/,'Q').replace(/^11/,'J')).join(' ');b.onclick=()=>{d.close();play(group.slice())};d.append(b)}
 d.showModal()
}
function updateStock(count){
 const pile=document.getElementById('stockPile');document.getElementById('stockCount').textContent=count;
 pile.classList.toggle('empty',count===0);pile.setAttribute('role','img');pile.setAttribute('aria-label',count===0?'Draw pile empty':count+' cards in draw pile')
}
function wireMenu(){
 root.GameSound?.wire();const menu=document.getElementById('gameMenu');if(!menu)return;
 menu.addEventListener('click',e=>{if(e.target.closest('.menu-panel button,.menu-panel a'))menu.open=false});
 document.addEventListener('click',e=>{if(menu.open&&!menu.contains(e.target))menu.open=false});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.open){menu.open=false;menu.querySelector('summary').focus()}});
}
function wireDrawer(id,openId,render){
 const d=document.getElementById(id),handle=document.getElementById('logHandle'),open=()=>{if(handle.hidden)return;if(!d.open)d.showModal();render()};
 document.getElementById(openId).addEventListener('click',open);
 handle.addEventListener('click',open);
 d.addEventListener('click',e=>{if(e.target===d){const box=d.getBoundingClientRect();if(e.clientX>box.right||e.clientX<box.left||e.clientY>box.bottom)d.close()}});
 let start=null;
 document.addEventListener('touchstart',e=>{const t=e.touches[0];if(e.touches.length!==1)return;start={x:t.clientX,y:t.clientY,drawer:d.open}}, {passive:true});
 document.addEventListener('touchend',e=>{if(!start)return;const t=e.changedTouches[0],dx=t.clientX-start.x,dy=t.clientY-start.y;const horizontal=Math.abs(dx)>Math.abs(dy)*1.4;
  if(horizontal&&start.drawer&&dx<-65)d.close();
  else if(horizontal&&!start.drawer&&start.x<=46&&dx>65)open();
  start=null
 },{passive:true});
 document.addEventListener('touchcancel',()=>{start=null},{passive:true});
}
// Split into text and real card tokens; never insert player names or log text as HTML.
function logTokens(value){
 const text=String(value),parts=[];let cursor=0;
 for(const match of text.matchAll(/(10|[2-9JQKA])([♠♥♣♦])/g)){
  if(match.index>cursor)parts.push({text:text.slice(cursor,match.index)});
  parts.push({text:match[0],suit:match[2],colour:'♥♦'.includes(match[2])?'red':'black'});cursor=match.index+match[0].length
 }
 if(cursor<text.length)parts.push({text:text.slice(cursor)});
 return parts
}
function logEntry(value){
 const e=document.createElement('div');e.className='log-entry';
 for(const part of logTokens(value)){
  if(!part.suit){e.append(document.createTextNode(part.text));continue}
  const card=document.createElement('span');card.className='log-card log-card-'+part.colour;card.textContent=part.text;e.append(card)
 }
 return e
}
// The pile lift is deliberately slower than a normal card play. It is a
// presentation-only effect; the authoritative hand and turn update at once.
let pickupNodes=[],pickupHidden=[],pickupTimer=null,pickupIds=new Set();
function rehidePickup(){if(!pickupIds.size)return;for(const e of document.querySelectorAll('#hand [data-card-id]'))if(pickupIds.has(e.dataset.cardId)){e.style.visibility='hidden';if(!pickupHidden.includes(e))pickupHidden.push(e)}}
function clearPickupMotion(){
 if(pickupTimer!==null)clearTimeout(pickupTimer);pickupTimer=null;
 for(const e of pickupNodes){e.getAnimations().forEach(a=>a.cancel());e.remove()}
 for(const e of pickupHidden)e.style.visibility='';
 pickupNodes=[];pickupHidden=[];pickupIds.clear();
}
function pickupMotion({move,origin,destination,makeCard,makeBack,mine,hide=[],extraOrigins=new Map(),blindOrigin=null,delay=0}){
 clearPickupMotion();
 if(matchMedia('(prefers-reduced-motion: reduce)').matches||!origin||!destination||!move?.count)return;
 const stack=(move.cards||[]).slice(-5).map((c,i,a)=>({c,r:{left:origin.left-(a.length-i-1)*2,top:origin.top-(a.length-i-1)*1.4,width:origin.width,height:origin.height}}));
 for(const c of move.extra||[])stack.push({c,r:blindOrigin||extraOrigins.get(c.id)||origin,reveal:delay>0});
 if(blindOrigin&&!(move.extra||[]).length&&makeBack)stack.push({c:null,r:blindOrigin,back:true});
 if(!stack.length)return;
 pickupHidden=hide.slice();if(mine)pickupIds=new Set(hide.map(el=>el.dataset.cardId).filter(Boolean));for(const el of hide)el.style.visibility='hidden';
 const duration=615,stagger=35,total=delay+duration+(stack.length-1)*stagger+45;
 stack.forEach(({c,r,back,reveal},i)=>{
  const card=back?makeBack():makeCard(c);if(reveal)card.style.opacity=0;card.classList.add('motion-card','pickup-motion-card');card.setAttribute('aria-hidden','true');
  Object.assign(card.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',zIndex:String(82+i)});
  document.body.append(card);pickupNodes.push(card);
  const scale=mine?Math.min(1.1,62/r.width):Math.min(.68,27/r.width);
  const dx=destination.left+destination.width/2-r.left-r.width*scale/2+(i-(stack.length-1)/2)*3;
  const dy=destination.top+destination.height/2-r.top-r.height*scale/2;
  const tilt=(i-(stack.length-1)/2)*3;
  card.animate([
   {transform:'translate(0,0) rotate('+tilt+'deg) scale(1)',opacity:1,offset:0},
   {transform:'translate(0,-7px) rotate('+(tilt-4)+'deg) scale(1.04)',opacity:1,offset:.18},
   {transform:'translate('+(dx*.85)+'px,'+(dy*.85)+'px) rotate('+(tilt*.5)+'deg) scale('+Math.max(scale,.78)+')',opacity:1,offset:.78},
   {transform:'translate('+dx+'px,'+dy+'px) rotate(0deg) scale('+scale+')',opacity:0.12,offset:1}
  ],{duration,delay:delay+i*stagger,fill:reveal?'forwards':'both',easing:'cubic-bezier(.28,.12,.3,1)'});
 });
 const badge=document.createElement('span');badge.className='pickup-badge';badge.textContent='+'+move.count;badge.setAttribute('aria-hidden','true');
 Object.assign(badge.style,{left:origin.left+origin.width/2+'px',top:origin.top-12+'px'});
 document.body.append(badge);pickupNodes.push(badge);
 const bx=destination.left+destination.width/2-(origin.left+origin.width/2),by=destination.top+destination.height/2-origin.top-15;
 badge.animate([{transform:'translate(-50%,0)',opacity:0},{transform:'translate(-50%,-5px)',opacity:1,offset:.18},{transform:'translate(calc(-50% + '+(bx*.7)+'px),'+(by*.7)+'px)',opacity:1,offset:.66},{transform:'translate(calc(-50% + '+bx+'px),'+by+'px)',opacity:0}],{duration:total-delay-20,delay,fill:'both',easing:'ease-in-out'});
 pickupTimer=setTimeout(clearPickupMotion,total);
}
root.TableUI={controls,hintParts,update,updateStock,clearCountdown,isOwnTurn,resetTurnCue,blindFlip,clearBlindMotion,clockwiseSeats,jumpTarget,chooseJump,closeJump,wireMenu,wireDrawer,logTokens,logEntry,pickupMotion,clearPickupMotion,rehidePickup};
if(typeof module!=='undefined')module.exports=root.TableUI;
})(globalThis);
