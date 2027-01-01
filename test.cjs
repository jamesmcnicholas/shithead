const assert=require('node:assert/strict'),E=require('./client/engine.js');
const c=(r,s='♠')=>({id:r+s,r,s});
const startSolo=g=>{assert(E.start(g));assert(E.begin(g,g.countdownUntil))};
const state=(pile,hand,turn=0)=>({players:[{hand,up:[c(9,'♣')],down:[]},{hand:[c(8)],up:[],down:[]}],stock:[],pile,burned:[],turn,phase:'play',winner:null,events:[],burns:[0,0],moves:0});
let g=state([c(12)],[c(2),c(3),c(7),c(10)]);assert(!E.canPlay(g,0,[c(7).id]));assert(E.play(g,0,[c(2).id]));assert.equal(E.effective(g.pile),2);
g=state([c(7)],[c(3),c(8)]);assert(E.play(g,0,[c(3).id]));assert.equal(E.effective(g.pile),7);assert(!E.legalRank(g,8));assert(E.legalRank(g,6));
g=state([c(11)],[c(10)]);assert(E.play(g,0,[c(10).id]));assert.equal(g.pile.length,0);assert.equal(g.turn,0);
g=state([c(7),c(7,'♥'),c(7,'♣')],[c(7,'♦')],1);assert(E.canPlay(g,0,[c(7,'♦').id]));assert(E.play(g,0,[c(7,'♦').id]));assert.equal(g.turn,0);assert.equal(g.burned.length,4);
g=state([c(14)],E.SUITS.map(s=>c(4,s)),1);const fourIds=g.players[0].hand.map(x=>x.id);
assert(!E.play(g,0,fourIds));assert.deepEqual(E.options(g,0),[]);
g.turn=0;assert(!E.play(g,0,fourIds));assert(E.canPickUp(g,0));
g.pile=[c(3)];assert(E.play(g,0,fourIds));assert.equal(g.burned.length,5);assert.equal(g.turn,0);
g=state([c(4)],E.SUITS.map(s=>c(8,s)),1);assert(!E.play(g,0,g.players[0].hand.map(x=>x.id)));assert.deepEqual(E.options(g,0),[]);
g=state([c(8)],[c(8,'♥'),c(8,'♣'),c(8,'♦')],1);assert(!E.canPlay(g,0,['8♥','8♣']));assert(E.play(g,0,['8♥','8♣','8♦']));assert.equal(g.burned.length,4);
g=state([c(12)],[]);g.players[0].up=[];g.players[0].down=[c(4)];assert(E.play(g,0,[c(4).id]));assert.equal(g.players[0].hand.length,2);assert.equal(g.turn,1);
// Pickups are forced only when no legal play exists, including specials and blind turns.
for(const r of [2,3,10,12,13]){g=state([c(12,'♥')],[c(r)]);assert(!E.canPickUp(g,0));assert(!E.pickUp(g,0))}
g=state([c(12)],[c(4)]);assert(E.canPickUp(g,0));assert(E.pickUp(g,0));assert.equal(g.pile.length,0);
g=state([c(14)],E.SUITS.map(s=>c(4,s)));assert(E.canPickUp(g,0));assert(E.pickUp(g,0));
g=state([c(12)],[]);g.players[0].up=[];g.players[0].down=[c(4)];assert(!E.pickUp(g,0));assert(E.play(g,0,['4♠']));assert.equal(g.players[0].hand.length,2);
// Starting rank is computed from hands after swaps, skipping 2/3 until necessary.
g=E.create();g.players[0].hand=[c(2),c(5),c(12)];g.players[1].hand=[c(3),c(4),c(14)];startSolo(g);
assert.equal(g.openingRank,4);assert.equal(g.turn,-1);assert(!E.canPlay(g,0,['2♠']));assert(!E.canPlay(g,1,['3♠']));assert(E.canPlay(g,1,['4♠']));assert(E.play(g,1,['4♠']));assert.equal(g.turn,0);assert.equal(g.openingRank,null);
g=E.create();g.players[0].hand=[c(4),c(9),c(12)];g.players[1].hand=[c(4,'♥'),c(7),c(10)];startSolo(g);assert(E.canPlay(g,0,['4♠']));assert(E.canPlay(g,1,['4♥']));assert(E.play(g,0,['4♠']));assert.equal(g.turn,1);
assert.equal(E.openingRank([{hand:[c(2),c(3)]},{hand:[c(3,'♥')]}]),2);
g=state([c(12)],[]);g.players[0].up=[c(4),c(5),c(8)];g.players[0].down=[c(11)];
assert(E.canFailUp(g,0));assert(!E.canPickUp(g,0));assert(!E.pickUp(g,0));assert(!E.failUp(g,0,'11♠'));assert(E.failUp(g,0,'5♠'));assert.deepEqual(g.players[0].hand.map(c=>c.id),['5♠','12♠']);assert.deepEqual(g.players[0].up.map(c=>c.id),['4♠','8♠']);assert.equal(g.players[0].down.length,1);assert.equal(g.turn,1);
g=state([c(12)],[]);g.players[0].up=[c(4),c(2)];assert(!E.canFailUp(g,0));assert(!E.failUp(g,0,'4♠'));
let max=0,rounds=300;
for(let i=0;i<rounds;i++){g=E.create();startSolo(g);for(let n=0;n<1200&&g.phase==='play';n++){
 const p=g.turn===-1?([0,1].filter(i=>E.options(g,i).length)[0]):g.turn,opts=E.options(g,p);if(p===1)assert(E.bot(g));else if(opts.length)assert(E.play(g,p,opts[Math.floor(Math.random()*opts.length)]));else if(E.canFailUp(g,p))assert(E.failUp(g,p,E.cards(g,p)[0].id));else assert(E.pickUp(g,p));
 const all=[...g.stock,...g.pile,...g.burned,...g.players.flatMap(p=>[...p.hand,...p.up,...p.down])];assert.equal(all.length,52);assert.equal(new Set(all.map(c=>c.id)).size,52);max=Math.max(max,g.moves);
}assert.equal(g.phase,'done')}
console.log('Passed house-rule tests and '+rounds+' complete simulated games. Max moves: '+max);
const UI=require('./client/table-ui.js');
const active={phase:'play',turn:true,rule:'7 or lower',pileCount:4,selection:1,otherName:'Opponent'};
assert.equal(UI.controls({...active,canPick:true}).action,'pickup');
assert.equal(UI.controls({...active,canPick:true}).label,'Pick up (4)');
assert.equal(UI.controls({...active,valid:true}).action,'play');
assert.equal(UI.controls(active).action,null);
assert.equal(UI.controls({...active,turn:false,valid:true}).label,'JUMP IN');
assert.equal(UI.controls({...active,turn:false,canJump:true}).action,'jump');
assert.equal(UI.controls({...active,turn:false,canJump:true,pending:true}).action,null);
assert.equal(UI.controls({...active,turn:false,canJump:false,valid:false}).action,null);
assert(UI.isOwnTurn(active));assert(!UI.isOwnTurn({...active,turn:false}));assert(!UI.isOwnTurn({...active,openingRank:4}));assert(!UI.isOwnTurn({...active,phase:'setup'}));assert(!UI.isOwnTurn({...active,out:true}));
assert.deepEqual(UI.jumpTarget([['7♦']],[]),['7♦']);
assert.deepEqual(UI.jumpTarget([['4♠','4♥','4♣','4♦'],['7♦']],['4♠']),['4♠','4♥','4♣','4♦']);
assert.equal(UI.jumpTarget([['4♠'],['7♦']],[]),null);
for(let count=2;count<=5;count++)for(let me=0;me<count;me++){const seats=UI.clockwiseSeats(count,me);assert.equal(seats.length,count-1);assert.equal(seats[0],(me+1)%count);assert.equal(seats.at(-1),(me+count-1)%count);assert(!seats.includes(me));for(let i=1;i<seats.length;i++)assert.equal(seats[i],(seats[i-1]+1)%count)}
assert.equal(UI.controls({...active,canBlind:true}).action,null);
assert.equal(UI.controls({phase:'setup'}).action,'start');assert.equal(UI.controls({phase:'countdown',turn:true,valid:true,canJump:true}).action,null);
assert.equal(UI.controls({phase:'setup',multiplayer:true}).action,'ready');
assert.equal(UI.controls({phase:'setup',multiplayer:true,ready:true}).action,null);
assert.equal(UI.controls({...active,pending:true,canPick:true}).action,null);
assert.equal(UI.controls({phase:'done',multiplayer:true,host:true}).action,'again');
assert.equal(UI.controls({phase:'done',multiplayer:true,host:false}).action,null);
assert.equal(UI.controls({...active,turn:false,openingRank:4,canJump:true}).label,'Select 4s');
assert.equal(UI.controls({...active,turn:false,openingRank:4,valid:true}).label,'Play 1 card');
assert.equal(UI.controls({...active,turn:false,openingRank:4}).action,null);
assert.equal(UI.controls({...active,canFailUp:true,selection:0}).action,null);assert.equal(UI.controls({...active,canFailUp:true,selection:1}).action,'failedUp');assert.equal(UI.controls({...active,canFailUp:true,selection:1}).label,'Pick up (5)');
console.log('Passed single-action control tests.');
// Custom actions apply to the assigned rank, not to hard-coded 2/3/7/10.
const cfg=overrides=>E.normalizeConfig(overrides);
g=state([c(14)],[c(2),c(5),c(10)]);g.config=cfg({ranks:{2:'normal',5:'burn',10:'normal'}});assert(!E.canPlay(g,0,['2♠']));assert(!E.canPlay(g,0,['10♠']));assert(E.play(g,0,['5♠']));assert.equal(g.pile.length,0);assert.equal(g.turn,0);
g=state([c(12)],[c(8)]);g.config=cfg({ranks:{8:'invisible'}});assert(E.play(g,0,['8♠']));assert.equal(E.effective(g.pile,g.config),12);
g=state([c(4)],[c(9)]);g.config=cfg({ranks:{7:'normal',9:'low'}});assert(E.play(g,0,['9♠']));assert(E.legalRank(g,8));assert(!E.legalRank(g,11));assert.equal(E.constraint(g),'9 or lower');
g=state([c(4)],[c(9)]);g.config=cfg({ranks:{9:'lowStrict'}});assert(E.play(g,0,['9♠']));assert(!E.legalRank(g,9));assert(E.legalRank(g,8));
g=state([c(4)],[c(8)]);g.config=cfg({ranks:{8:'skip'}});assert(E.play(g,0,['8♠']));assert.equal(g.turn,0);
g=state([c(4)],[c(8)]);g.config=cfg({ranks:{8:'again'}});assert(E.play(g,0,['8♠']));assert.equal(g.turn,0);assert.equal(g.pile.length,2);
g=state([c(14)],[c(8)]);g.config=cfg({ranks:{8:'reverseGlass'}});assert(E.play(g,0,['8♠']));assert.equal(E.effective(g.pile,g.config),14);assert.equal(g.direction,-1);
g=state([c(4)],[c(9)]);g.config=cfg({ranks:{9:'match'}});assert(E.play(g,0,['9♠']));assert(E.legalRank(g,9));assert(!E.legalRank(g,11));
g=state([c(7),c(7,'♥'),c(7,'♣')],[c(7,'♦')],1);g.config=cfg({jumpIn:false});assert(!E.canPlay(g,0,['7♦']));g.turn=0;assert(E.play(g,0,['7♦']));assert.equal(g.pile.length,0);
g=state([c(7),c(7,'♥'),c(7,'♣')],[c(7,'♦')]);g.config=cfg({fourBurn:false});assert(!g.config.jumpIn);assert(E.play(g,0,['7♦']));assert.equal(g.pile.length,4);
g=state([c(12)],[]);g.players[0].up=[c(4)];g.config=cfg({faceUpPickup:false});assert(!E.canFailUp(g,0));assert(E.pickUp(g,0));assert.equal(g.players[0].up.length,1);
g=state([c(5)],[c(6)]);g.config=cfg({forcedPickup:false});assert(E.canPickUp(g,0));assert.equal(UI.controls({...active,valid:true,canPick:true}).action,'play');assert(E.pickUp(g,0));
g=E.create(Math.random,cfg({lowestOpens:false}));startSolo(g);assert.equal(g.openingRank,null);assert.equal(g.turn,0);
assert.deepEqual(E.normalizeConfig(null),E.normalizeConfig(E.DEFAULT_CONFIG));
assert.equal(E.normalizeConfig({ranks:{4:'unknown'}}).ranks[4],'normal');
console.log('Passed configurable-rank and toggle tests.');
const tokens=UI.logTokens('Opponent played 10♥ A♣ 3♦ 7♠. · burned 4 cards');
assert.deepEqual(tokens.filter(t=>t.suit).map(t=>[t.text,t.colour]),[['10♥','red'],['A♣','black'],['3♦','red'],['7♠','black']]);
assert.equal(tokens.map(t=>t.text).join(''),'Opponent played 10♥ A♣ 3♦ 7♠. · burned 4 cards');
assert.deepEqual(UI.logTokens('Picked up 10 cards.'),[{text:'Picked up 10 cards.'}]);
console.log('Passed activity log card-colour tests.');
g=state([c(4,'♥'),c(5,'♦'),c(6,'♥'),c(8,'♥'),c(9,'♦'),c(11,'♦'),c(12,'♥')],[c(3,'♣')]);g.config=E.normalizeConfig({ranks:{3:'normal'}});assert(E.pickUp(g,0));assert.equal(g.lastPickup.count,7);assert.equal(g.lastPickup.cards.length,5);assert.equal(g.lastPickup.player,0);
g=state([c(12)],[]);g.players[0].up=[c(4),c(5)];assert(E.failUp(g,0,'4♠'));assert.equal(g.lastPickup.count,2);assert.equal(g.lastPickup.extra[0].id,'4♠');
console.log('Passed pickup animation event tests.');

g=state([c(12,'♥')],[]);g.players[0].up=[];g.players[0].down=[c(4),c(9,'♣')];assert(E.play(g,0,['4♠']));assert.equal(g.lastBlind.index,0);assert(g.lastBlind.failed);assert.equal(g.lastPickup.extra[0].id,'4♠');assert(!g.events.at(-1).includes('4♠'));
g=state([c(4,'♥')],[]);g.players[0].up=[];g.players[0].down=[c(8),c(9,'♣')];assert(E.play(g,0,['8♠']));assert.equal(g.lastBlind.card.id,'8♠');assert(!g.lastBlind.failed);assert.equal(g.pile.at(-1).id,'8♠');
console.log('Passed blind-card reveal and privacy tests.');

g=E.create();assert(E.start(g));assert.equal(g.phase,'countdown');assert(!E.play(g,0,[g.players[0].hand[0].id]));assert(!E.begin(g,g.countdownUntil-1));assert(E.begin(g,g.countdownUntil));assert.equal(g.phase,'play');
console.log('Passed solo countdown lock tests.');

g=state([c(4)],[c(8),c(8,'♥'),c(11)]);g.config=cfg({ranks:{8:'skip'}});assert(E.play(g,0,['8♠','8♥']));assert.equal(g.turn,1);assert(g.events.at(-1).includes('skip 2 players'));
g=state([c(8),c(8,'♥')],[c(8,'♣'),c(8,'♦'),c(11)]);g.config=cfg({ranks:{8:'skipGlass'}});assert(E.play(g,0,['8♣','8♦']));assert.equal(g.turn,0);assert.equal(g.pile.length,0);
console.log('Passed stacked skip and burn precedence tests.');

g=state([c(12)],[]);g.players[0].up=[c(4),c(4,'♥'),c(5)];g.players[0].down=[c(11)];
for(const ids of [[],['4♠','5♠'],['4♠','4♠'],['4♠','11♠']]){assert(!E.failUp(g,0,ids));assert.equal(g.players[0].up.length,3);assert.equal(g.pile.length,1)}
assert(E.failUp(g,0,['4♠','4♥']));assert.deepEqual(g.players[0].hand.map(c=>c.id),['4♠','4♥','12♠']);assert.equal(g.lastPickup.count,3);assert.equal(g.lastPickup.extra.length,2);assert.deepEqual(g.players[0].up.map(c=>c.id),['5♠']);assert.equal(g.players[0].down.length,1);assert.equal(g.turn,1);
assert.equal(UI.controls({...active,canFailUp:true,selection:2}).action,'failedUp');assert.equal(UI.controls({...active,canFailUp:true,selection:2}).label,'Pick up (6)');
console.log('Passed matching face-up pickup and count tests.');
for(const phase of ['setup','countdown','play','done']){
 const cue=UI.controls({...active,phase,spectator:true,turn:true,canJump:true,valid:true,host:true});
 assert.equal(cue.action,null);assert.match(cue.label,/Watching/);
}

assert.deepEqual(UI.hintParts('Your turn · 7 or lower','7 or lower'),[{text:'Your turn · 7 or '},{text:'lower',colour:'lower'},{text:''}]);
assert.deepEqual(UI.hintParts('Higher’s turn · 9 or higher','9 or higher'),[{text:'Higher’s turn · 9 or '},{text:'higher',colour:'higher'},{text:''}]);
assert.deepEqual(UI.hintParts('Your turn · Below 7','Below 7'),[{text:'Your turn · '},{text:'Below',colour:'lower'},{text:' 7'}]);
assert.deepEqual(UI.hintParts('Lower’s turn · Match 7','Match 7'),[{text:'Lower’s turn · Match 7'}]);
assert.deepEqual(UI.hintParts('Sending move…','7 or lower'),[{text:'Sending move…'}]);

// Run sound cues against a Web Audio stand-in: gesture-gated, distinct,
// suppress background audio and persist the mute choice.
{
 const vm=require('node:vm'),fs=require('node:fs'),listeners={},clicks={},prefs=new Map(),starts=[];
 const param=()=>({value:0,setValueAtTime(){},exponentialRampToValueAtTime(){}});
 let contexts=0,context;
 class Audio {
  constructor(){contexts++;context=this;this.state='suspended';this.sampleRate=48000;this.currentTime=1;this.destination={}}
  resume(){this.state='running';return Promise.resolve()}
  suspend(){this.state='suspended';return Promise.resolve()}
  createBuffer(){return {getChannelData:()=>new Float32Array(this.sampleRate)}}
  createBufferSource(){return {connect(){},start(){starts.push('noise')},stop(){}}}
  createOscillator(){return {frequency:param(),connect(){},start(){starts.push('tone')},stop(){}}}
  createBiquadFilter(){return {frequency:param(),Q:param(),connect(){}}}
  createGain(){return {gain:param(),connect(){}}}
 }
 const button={textContent:'',setAttribute(){},addEventListener:(k,v)=>clicks[k]=v};
 const document={hidden:false,getElementById:()=>button,addEventListener:(k,v)=>listeners[k]=v};
 const localStorage={getItem:k=>prefs.get(k),setItem:(k,v)=>prefs.set(k,v)};
 const world={AudioContext:Audio,document,localStorage};
 vm.runInNewContext(fs.readFileSync('client/sound.js','utf8'), world);
 const sound=world.GameSound;sound.wire();sound.play('play');assert.equal(contexts,0);
 listeners.touchend();assert.equal(context.state,'running');
 sound.play('play');sound.play('pickup');sound.play('burn');sound.play('turn');sound.play('countdown');
 assert.deepEqual(starts,['noise','noise','noise','noise','noise','noise','noise','noise','tone','tone']);
 document.hidden=true;sound.play('play');assert.equal(starts.length,10);document.hidden=false;
 clicks.click();assert.equal(context.state,'suspended');assert.equal(button.textContent,'Sound: off');assert.equal(prefs.get('shithead-sound'),'off');listeners.click();sound.play('burn');assert.equal(starts.length,10);
 clicks.click();assert.equal(context.state,'running');assert.equal(button.textContent,'Sound: on');sound.play('play');assert.equal(starts.length,12);
 // Reload reads the same stored mute choice.
 clicks.click();vm.runInNewContext(fs.readFileSync('client/sound.js','utf8'),world);world.GameSound.wire();assert.equal(button.textContent,'Sound: off');listeners.touchend();assert.equal(contexts,1);
}
console.log('Passed directional hint and sound preference tests.');

// Gold hints are based on legal groups under actual house rules, not merely
// the printed rank; a matching three-card run uses the entire pile.
{
 const g=state([c(12)],[c(10),c(4),c(7)]);
 assert.deepEqual(E.burnableCards(g,E.cards(g,0),E.options(g,0)),['10♠']);
 g.config=cfg({ranks:{10:'normal',4:'burn',7:'burnRank'}});
 assert.deepEqual(E.burnableCards(g,E.cards(g,0),E.options(g,0)),['4♠']);
 const card=(r,s)=>({r,s,id:r+s});
 g.config=E.normalizeConfig(null);g.pile=['♠','♥','♣'].map(s=>card(7,s));g.players[0].hand=[card(7,'♦'),card(10,'♣')];g.turn=1;
 assert.deepEqual(E.burnableCards(g,E.cards(g,0),E.options(g,0)),['7♦']);
 g.config=cfg({jumpIn:false});assert.deepEqual(E.burnableCards(g,E.cards(g,0),E.options(g,0)),[]);
}
