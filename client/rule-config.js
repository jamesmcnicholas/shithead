(function(root){
'use strict';
const E=root.Shithead;
const KEY='shithead-rules-v1';
const flags={
 fourBurn:{name:'Four of a kind burns',desc:'Four identical ranks in a row clear the pile.'},
 jumpIn:{name:'Jump in',desc:'Complete a matching run already on the pile, even out of turn. Four or more cards from your hand must be played legally on your own turn.'},
 forcedPickup:{name:'Forced pickup only',desc:'You cannot pick up if you have a valid play.'},
 faceUpPickup:{name:'Take face-up cards',desc:'If none of your face-up cards can play, take one or more matching ranks with the pile.'},
 lowestOpens:{name:'Lowest card opens',desc:'After swaps, first eligible player to play the lowest rank opens (4, 5, … A, 2, 3).'}
};
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n};
function load(){try{return E.normalizeConfig(JSON.parse(localStorage.getItem(KEY)||'null'))}catch{return E.normalizeConfig(null)}}
function save(c){try{localStorage.setItem(KEY,JSON.stringify(E.normalizeConfig(c)))}catch{}}
function renderRules(target,input){const c=E.normalizeConfig(input);target.replaceChildren();
 target.append(el('p',null,'Empty your hand, then your face-up and blind cards. Draw back up to three while cards remain in the stock.'));
 const list=el('div','rule-list');for(const r of E.RANKS){const k=c.ranks[r];if(k==='normal')continue;const row=el('div'),badge=el('b','mini-rank',E.label(r)),info=el('div');info.append(el('strong',null,E.RULES[k].name),el('p',null,E.RULES[k].desc));row.append(badge,info);list.append(row)}
 if(!list.children.length)list.append(el('p',null,'All ranks follow the normal matching or higher rule.'));target.append(list);
 const h=el('h3','config-section-title','General rules');target.append(h);
 const general=el('div','rules-flags');for(const k of E.FLAGS){const row=el('div','rule-flag');row.append(el('span',null,flags[k].name),el('span',c[k]?'rule-on':'rule-off',c[k]?'ON':'OFF'));general.append(row)}target.append(general);
 target.append(el('p',null,'Ordinary ranks follow the current limit. Multiple matching cards can be played together. A failed blind card joins the pile in your hand. The last remaining player loses; repeated positions can end in a draw.'));
}
function wire({get,canEdit,onSave}){
 const dialog=document.getElementById('configDialog'),rows=document.getElementById('rankRules'),general=document.getElementById('generalRules'),summary=document.getElementById('rulesSummary');
 let draft=E.normalizeConfig(get()),selects={},checks={};
 function updateDeps(){checks.jumpIn.disabled=!checks.fourBurn.checked;if(!checks.fourBurn.checked){checks.jumpIn.checked=false;draft.jumpIn=false}}
 function populate(){
  rows.replaceChildren();general.replaceChildren();selects={};checks={};
  for(const flag of E.FLAGS){const label=el('label','config-toggle');const info=el('div');info.append(el('strong',null,flags[flag].name),el('small',null,flags[flag].desc));const check=document.createElement('input');check.type='checkbox';check.checked=draft[flag];check.id='rule-'+flag;check.setAttribute('aria-label',flags[flag].name);check.addEventListener('change',()=>{draft[flag]=check.checked;updateDeps()});checks[flag]=check;label.append(info,check);general.append(label)}
  for(const r of E.RANKS){const row=el('div','config-rank-row');const tag=el('label','rank-token',E.label(r));const select=document.createElement('select');select.id='rank-rule-'+r;tag.htmlFor=select.id;select.setAttribute('aria-label','Rule for '+E.label(r));for(const [k,meta] of Object.entries(E.RULES)){const option=el('option',null,meta.name);option.value=k;select.append(option)}select.value=draft.ranks[r];select.addEventListener('change',()=>{draft.ranks[r]=select.value;hint.textContent=E.RULES[select.value].desc});const hint=el('small','rank-hint',E.RULES[select.value].desc);const col=el('div','rank-select');col.append(select,hint);row.append(tag,col);rows.append(row);selects[r]=select}
  updateDeps();
 }
 function open(){if(!canEdit())return;draft=E.normalizeConfig(get());populate();dialog.showModal()}
 for(const b of document.querySelectorAll('[data-config-open]'))b.addEventListener('click',open);
 document.getElementById('configReset').onclick=()=>{draft=E.normalizeConfig(null);populate()};
 document.getElementById('configSave').onclick=()=>{if(!canEdit()){dialog.close();return}const c=E.normalizeConfig(draft);onSave(c);save(c);dialog.close()};
 document.getElementById('configClose').onclick=()=>dialog.close();
 document.getElementById('rulesBtn').addEventListener('click',()=>{renderRules(summary,get());document.getElementById('rulesDialog').showModal()});
 return {refreshRules(){if(document.getElementById('rulesDialog').open)renderRules(summary,get())}};
}
root.RuleConfig={load,save,wire,renderRules};
})(globalThis);
