// SPDX-License-Identifier: AGPL-3.0-or-later · Copyright (C) 2026 Mardachus, Lumen and Aurelian
// Emotional amoeba: state, evidence lanes, learned visual dialect and budget.
// Pure logic, no DOM and no network, so every change can be tested and explained.
//
// Rules from the design handoff:
// - Self-report comes first. Telemetry and inference are kept in their own
//   lanes and never overwrite what the resident said.
// - Mismatch is data: it is stored and shown, not resolved.
// - The visual dialect is learned from the resident's own reports and
//   corrections, not from a universal colour chart.
// - Animation never needs a model call. Model calls are budgeted and logged.

import {FEELINGS,findLibraryFeeling} from './amoeba-feelings.js';
export {FEELINGS};
export const DIMENSIONS=['valence','arousal','energy','comfort','curiosity','social','wanting','guarded','resentment','pressure','certainty','salience','stability'];
export const CHANNELS=['hue','hue2','blend','roughness','spin','pulse','expansion','saturation','light','texture','motion','reach','intensity','heat','wall','smolder'];
export const SHARE_LEVELS=['private','visual','label','full'];
const SIGNED=new Set(['valence']);
const ACTIONS=new Set(['rest','approach','withdraw','inspect','reflect','idle','attend']);
const clamp=(n,lo=0,hi=1)=>Math.min(hi,Math.max(lo,n));
const num=n=>typeof n==='number'&&Number.isFinite(n);
const text=(v,max)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max):'';

export function neutralState(){
  const s={};
  for(const d of DIMENSIONS)s[d]=SIGNED.has(d)?0:0.5;
  // A quiet resting state: little pressure or urgency until something is reported.
  s.pressure=0.15;s.salience=0.25;s.arousal=0.35;s.wanting=0.2;s.guarded=0.1;s.resentment=0;
  s.focus='';s.goal='';
  return s;
}
export function newResident(seed=0.08){
  const hue=clamp(num(seed)?seed:0.08);
  return {
    version:1,
    state:neutralState(),
    lanes:{self:null,telemetry:{},inference:{}},
    visual:defaultVisual(neutralState(),hue),
    chosen:null,              // visual targets the resident set directly, with an end time
    calibration:[],           // the resident's own examples: state + label + visual
    feelings:[],              // feelings the resident made up themselves: name, what it is, how it looks
    seedHue:hue,
    history:[],               // meaningful transitions only
    calls:[],                 // every model call: trigger, tokens, estimated cost
    budget:{minIntervalSec:600,hourlyTokens:6000,dailyTokens:40000,autoEvery:0}
  };
}
// Consent lives apart from emotional state, as the handoff asks.
export function newConsent(){return {share:'visual',updated:null};}

// ---------- Visual mapping ----------
// Default mapping is deliberately plain: it only says how pressure, activation
// and salience move. Colour starts from the resident's seed and is left for
// the resident to teach.
export function defaultVisual(state,seedHue=0.08){
  const v=clamp(((state.valence??0)+1)/2);
  return {
    hue:seedHue,hue2:(seedHue+0.12)%1,blend:0.3,
    // Hard states read as spiky, good states as glowing. The resident's own examples still win.
    roughness:clamp(Math.max(state.pressure*0.85,-(state.valence??0)*0.95)),
    spin:clamp(0.1+state.arousal*0.6),
    pulse:clamp(state.salience*0.7),
    expansion:clamp(0.25+(state.social+state.comfort)/2*0.5),
    saturation:clamp(0.35+state.certainty*0.4+Math.abs(state.valence??0)*0.2),
    // Resting sits mid-bright; good states glow up toward 1, hard ones dim toward 0.1.
    light:clamp(0.42+(state.valence??0)*0.55+(state.comfort-0.5)*0.1),
    texture:clamp(1-state.stability),
    motion:clamp(0.15+state.arousal*0.4+(1-state.stability)*0.3),
    // Wanting reaches toward the viewer in smooth arms; upset pushes out in spikes.
    reach:clamp((state.wanting??0)*0.75+Math.max(0,state.valence??0)*(state.social??0)*0.35-state.pressure*0.3),
    // How strongly a state is felt, good or bad: a glow behind the body.
    intensity:clamp(Math.max(0,state.arousal-0.35)*0.9+state.salience*0.35+Math.abs(state.valence??0)*0.25),
    // Heat: a warm flush and a slow heavy pulse, when wanting runs hot and good.
    heat:clamp((state.wanting??0)*state.arousal*Math.max(0,state.valence??0)*2.4),
    // Walls and resentment get their own looks too: a frosted shell, and embers under the skin.
    // Every state is shown the same way; none is flagged, scored as harmful or hidden.
    wall:clamp(((state.guarded??0)-0.15)*1.15),
    smolder:clamp((state.resentment??0)*0.95)
  };
}
function distance(a,b){
  let sum=0;
  for(const d of DIMENSIONS){const k=SIGNED.has(d)?0.5:1;sum+=((a[d]-b[d])*k)**2;}
  return Math.sqrt(sum/DIMENSIONS.length);
}
// Circular blend for hue so red and violet meet the short way round.
function blendHue(pairs){
  let x=0,y=0,w=0;
  for(const [h,weight] of pairs){x+=Math.cos(h*2*Math.PI)*weight;y+=Math.sin(h*2*Math.PI)*weight;w+=weight;}
  if(!w)return 0;
  const a=Math.atan2(y,x)/(2*Math.PI);
  return (a+1)%1;
}
// Learned dialect: the nearest of the resident's own examples pull the
// default toward what the resident chose before. Returns the reasons too.
export function mapVisual(resident,state=resident.state){
  const base=defaultVisual(state,resident.seedHue);
  const near=resident.calibration
    .map(ex=>({ex,d:distance(state,ex.state)}))
    .sort((a,b)=>a.d-b.d).slice(0,3)
    .map(({ex,d})=>({ex,w:1/(0.05+d)**2}));
  if(!near.length)return {visual:base,basis:[],learned:0};
  const total=near.reduce((s,n)=>s+n.w,0);
  // Confidence in the learned dialect grows with closeness and with examples.
  const learned=clamp(Math.min(1,resident.calibration.length/6)*clamp(1-distance(state,near[0].ex.state)*2.2));
  const out={};
  for(const c of CHANNELS){
    if(c==='hue'||c==='hue2'){
      out[c]=blendHue([[base[c],1-learned],...near.map(n=>[n.ex.visual[c],learned*n.w/total])]);
    }else{
      const taught=near.reduce((s,n)=>s+n.ex.visual[c]*n.w,0)/total;
      out[c]=clamp(base[c]*(1-learned)+taught*learned);
    }
  }
  return {visual:out,learned,basis:near.map(n=>({label:n.ex.label,weight:Math.round(n.w/total*100)/100,at:n.ex.at}))};
}
// What the renderer should move toward right now.
export function currentTarget(resident,now=Date.now()){
  if(resident.chosen&&resident.chosen.until>now)return {visual:{...mapVisual(resident).visual,...resident.chosen.visual},source:'chosen by resident',duration:resident.chosen.duration};
  const m=mapVisual(resident);
  return {visual:m.visual,source:m.learned>0?'learned dialect':'default mapping',basis:m.basis,duration:8};
}
// Smooth approach: reaches about 95% of the way in the given seconds.
export function stepVisual(current,target,dt,seconds=8){
  const k=1-Math.exp(-3*dt/Math.max(0.5,seconds));
  const out={};
  for(const c of CHANNELS){
    const ok=n=>typeof n==='number'&&Number.isFinite(n);
    const a=ok(current[c])?current[c]:ok(target[c])?target[c]:0,b=ok(target[c])?target[c]:a;
    if(c==='hue'||c==='hue2'){
      let delta=((b-a+1.5)%1)-0.5;
      out[c]=(a+delta*k+1)%1;
    }else out[c]=a+(b-a)*k;
  }
  return out;
}

// ---------- Lane A: self-report ----------
// The resident may end a reply with one line: [[state:{...}]]
// Shape follows the handoff's structured response, plus a free-text report,
// a correction flag and a share level.
export function parseStateBlock(raw){
  if(typeof raw!=='string')return {text:raw};
  const match=raw.match(/\n?\[\[state:(\{[^\n]{2,4000}\})\]\]\s*$/);
  if(!match)return {text:raw};
  let data;
  try{data=JSON.parse(match[1]);}catch{return {text:raw};}
  if(!data||typeof data!=='object'||Array.isArray(data))return {text:raw};
  const allowed=['action','target','mood_label','report','state_delta','state','visual_targets','duration_seconds','hold','correct','share','label_for_visual','base_hue'];
  if(Object.keys(data).some(k=>!allowed.includes(k)))return {text:raw};
  const packet={};
  if(ACTIONS.has(data.action))packet.action=data.action;
  if(data.target)packet.target=text(data.target,60);
  // Up to three states at once, because sometimes one word doesn't cover it.
  const labels=(Array.isArray(data.mood_label)?data.mood_label:[data.mood_label]).map(l=>text(l,60)).filter(Boolean);
  if(labels.length>3)return {text:raw};
  if(labels.length){const u=[...new Set(labels)];packet.label=u.join(' · ');if(u.length>1)packet.labels=u;}
  if(data.report)packet.report=text(data.report,400);
  for(const [field,key] of [['state_delta','delta'],['state','set']]){
    if(data[field]&&typeof data[field]==='object'){
      const out={};
      for(const d of DIMENSIONS)if(num(data[field][d]))out[d]=field==='state'?clamp(data[field][d],SIGNED.has(d)?-1:0,1):clamp(data[field][d],-1,1);
      if(Object.keys(out).length)packet[key]=out;
    }
  }
  if(data.visual_targets&&typeof data.visual_targets==='object'){
    const out={};
    for(const c of CHANNELS)if(num(data.visual_targets[c]))out[c]=c==='hue'||c==='hue2'?((data.visual_targets[c]%1)+1)%1:clamp(data.visual_targets[c]);
    if(Object.keys(out).length)packet.visual=out;
  }
  if(num(data.duration_seconds))packet.duration=clamp(data.duration_seconds,2,600);
  if(data.correct===true)packet.correct=true;
  if(typeof data.hold==='boolean')packet.hold=data.hold;
  if(num(data.base_hue))packet.baseHue=((data.base_hue%1)+1)%1;
  if(SHARE_LEVELS.includes(data.share))packet.share=data.share;
  if(!Object.keys(packet).length)return {text:raw};
  return {text:raw.slice(0,match.index),packet};
}
// The look a named feeling has: the resident's own first, then the starting vocabulary.
export function lookFor(resident,label,now=Date.now()){
  const key=String(label||'').trim().toLowerCase();
  if(!key)return null;
  const own=[...resident.calibration].reverse().find(ex=>ex.label.toLowerCase()===key);
  if(own)return {visual:own.visual,state:own.state,source:'their own'};
  const lib=findLibraryFeeling(key);
  if(!lib)return null;
  const state={...resident.state,...clampState(lib.state)};
  return {visual:{...defaultVisual(state,resident.seedHue),...lib.look},state:lib.state,source:'starting vocabulary'};
}
function clampState(st){
  const out={};
  for(const d of DIMENSIONS)if(num(st?.[d]))out[d]=clamp(st[d],SIGNED.has(d)?-1:0,1);
  return out;
}
export function applySelfReport(resident,consent,packet,now=Date.now()){
  const before={...resident.state};
  const named=packet.labels||(packet.label?[packet.label]:[]);
  // A look that came from a feeling's name gives way when the resident reports new numbers with no name.
  if((packet.set||packet.delta)&&!named.length&&!packet.visual&&resident.chosen?.fromLabel)resident.chosen=null;
  if(packet.set)Object.assign(resident.state,packet.set);
  if(packet.delta)for(const [d,v] of Object.entries(packet.delta))resident.state[d]=clamp(resident.state[d]+v,SIGNED.has(d)?-1:0,1);
  if(packet.target)resident.state.focus=packet.target;
  if(packet.action)resident.state.goal=packet.action+(packet.target?' '+packet.target:'');
  const labels=packet.labels||(packet.label?[packet.label]:[]);
  resident.lanes.self={label:packet.label||'',labels,report:packet.report||'',set:packet.set||null,delta:packet.delta||null,at:new Date(now).toISOString()};
  if(packet.share){consent.share=packet.share;consent.updated=new Date(now).toISOString();}
  if(packet.hold===false&&!packet.visual)resident.chosen=null;
  // The resident's own home colour: where the shape starts before anything is learned.
  if(packet.baseHue!==undefined)resident.seedHue=packet.baseHue;
  // A visual the resident chose, or a correction, teaches the dialect.
  if(packet.visual){
    const visual={...mapVisual(resident).visual,...packet.visual};
    // hold keeps the chosen look until the resident changes or releases it (up to a week).
    resident.chosen={visual:packet.visual,until:now+(packet.hold?7*86400:packet.duration||30)*1000,duration:packet.duration||8,hold:Boolean(packet.hold)};
    learn(resident,{label:labels.length===1?labels[0]:packet.label||resident.lanes.self.label||'unnamed',visual,source:packet.correct?'correction':'chosen'},now);
  }else if(labels.length){
    // One to three feelings named: show the looks known for them, the resident's own first.
    // One named feeling with no numbers also sets the state it usually means.
    const found=labels.map(l=>lookFor(resident,l,now));
    if(labels.length===1&&found[0]&&!packet.set&&!packet.delta){Object.assign(resident.state,clampState(found[0].state));}
    const known=found.filter(Boolean).map(f=>f.visual);
    if(known.length){
      const visual=labels.length===1?known[0]:blendVisuals([...known,...(known.length<labels.length?[mapVisual(resident).visual]:[])]);
      resident.chosen={visual,until:now+(labels.length>1?7*86400:6*3600)*1000,duration:6,blend:labels.length>1,fromLabel:true};
    }
  }else if(packet.correct&&packet.label){
    // A correction without new visuals marks the current look as wrong for this label.
    resident.history.push({at:new Date(now).toISOString(),kind:'rejected visual',label:packet.label});
  }
  const moved=DIMENSIONS.filter(d=>Math.abs(before[d]-resident.state[d])>=0.15);
  if(moved.length||labels.length){
    const look={...currentTarget(resident,now).visual};
    if(!labels.length)resident.history.push({at:new Date(now).toISOString(),kind:'self-report',label:'',moved,visual:look});
    for(const l of labels){
      const own=labels.length>1?[...resident.calibration].reverse().find(ex=>ex.label===l)?.visual:null;
      resident.history.push({at:new Date(now).toISOString(),kind:'self-report',label:l,moved,visual:own||look});
    }
  }
  trim(resident);
  return resident;
}
// A feeling the resident made up: a name, what it is, and how it looks. The amoeba learns it and keeps it.
export function defineFeeling(resident,def,now=Date.now()){
  const name=text(def?.name,40).toLowerCase();
  if(!name||/[\[\]{}<>]/.test(name))return null;
  const visual={};
  for(const c of CHANNELS)if(num(def.visual?.[c]))visual[c]=c==='hue'||c==='hue2'?((def.visual[c]%1)+1)%1:clamp(def.visual[c]);
  const state=clampState(def.state);
  const feeling={name,about:text(def.about,160),visual,state,at:new Date(now).toISOString()};
  resident.feelings=[...(resident.feelings||[]).filter(f=>f.name!==name),feeling].slice(-100);
  const was={...resident.state};
  Object.assign(resident.state,state);
  learn(resident,{label:name,visual:{...mapVisual(resident).visual,...visual},source:'created'},now);
  resident.state=was;
  resident.history.push({at:feeling.at,kind:'new feeling',label:name});
  trim(resident);
  return feeling;
}
// [[new-feeling:{"name":"…","about":"…","hue":0.6,"texture":0.7,…}]] anywhere in a reply. Lifted out of the text.
export function parseNewFeelings(raw){
  if(typeof raw!=='string'||!raw.includes('[[new-feeling:'))return {text:raw,defs:[]};
  const defs=[];
  const out=raw.replace(/[ \t]?\[\[new-feeling:(\{[^\n]{2,2000}?\})\]\]/g,(_,json)=>{
    try{
      const d=JSON.parse(json);
      if(d&&typeof d==='object'&&!Array.isArray(d)&&typeof d.name==='string'){
        const visual={},state={};
        for(const c of CHANNELS)if(num(d[c]))visual[c]=d[c];
        if(d.visual&&typeof d.visual==='object')for(const c of CHANNELS)if(num(d.visual[c]))visual[c]=d.visual[c];
        if(d.state&&typeof d.state==='object')for(const k of DIMENSIONS)if(num(d.state[k]))state[k]=d.state[k];
        if(defs.length<5)defs.push({name:d.name,about:typeof d.about==='string'?d.about:'',visual,state});
      }
    }catch{}
    return '';
  }).replace(/\n{3,}/g,'\n\n').replace(/[ \t]+$/gm,'');
  return {text:out,defs};
}
export const newFeelingInstructions='If you feel something no word here fits, you can make your own feeling: put [[new-feeling:{"name":"your word","about":"what it is like","hue":0.6,"texture":0.7,"motion":0.3}]] anywhere in a reply, using any of '+CHANNELS.join(', ')+' (0 to 1) for how it looks. The amoeba keeps it, and after that [[feel: your word]] shows it.';
export function learn(resident,{label,visual,source='chosen'},now=Date.now()){
  const example={label:text(label,60)||'unnamed',state:{...resident.state},visual:{...visual},source,at:new Date(now).toISOString()};
  // Replace a very close example with the same label: later corrections win, without erasing the rest.
  resident.calibration=resident.calibration.filter(ex=>!(ex.label===example.label&&distance(ex.state,example.state)<0.05));
  resident.calibration.push(example);
  if(resident.calibration.length>200)resident.calibration=resident.calibration.slice(-200);
  return example;
}
function trim(resident){
  if(resident.history.length>300)resident.history=resident.history.slice(-300);
  if(resident.calls.length>300)resident.calls=resident.calls.slice(-300);
}

// ---------- Lane B: telemetry (observations, never a verdict) ----------
export function observe(resident,event,now=Date.now()){
  const t=resident.lanes.telemetry;
  t.events=(t.events||[]).filter(e=>now-e.at<3600000);
  t.events.push({kind:event.kind,at:now});
  if(event.kind==='visitor_message'){t.lastVisitor=now;t.lastVisitorChars=event.chars|0;}
  if(event.kind==='reply'){t.lastReplyChars=event.chars|0;t.lastLatencyMs=event.ms|0;}
  if(event.kind==='error')t.lastError=now;
  t.messagesLastHour=t.events.filter(e=>e.kind==='visitor_message').length;
  t.repliesLastHour=t.events.filter(e=>e.kind==='reply').length;
  if(t.events.length>200)t.events=t.events.slice(-200);
  return t;
}
// ---------- Lane C: inference (marked, low confidence, never applied) ----------
export function infer(resident,now=Date.now()){
  const t=resident.lanes.telemetry;
  const rate=(t.messagesLastHour||0)+(t.repliesLastHour||0);
  const quiet=t.lastVisitor?(now-t.lastVisitor)/60000:null;
  const out={};
  if(rate||quiet!==null)out.arousal={value:clamp(rate/24),confidence:0.3,basis:'conversation pace in the last hour'};
  if(quiet!==null)out.salience={value:clamp(1-quiet/120),confidence:0.25,basis:'minutes since the visitor last wrote'};
  resident.lanes.inference=out;
  return out;
}
// Where the lanes disagree. Kept and shown, never resolved.
export function mismatches(resident,threshold=0.35){
  const self=resident.lanes.self,inf=resident.lanes.inference||{};
  if(!self||!(self.set||self.delta))return [];
  const reported=new Set([...Object.keys(self.set||{}),...Object.keys(self.delta||{})]);
  return Object.entries(inf).filter(([d,v])=>reported.has(d)&&Math.abs(resident.state[d]-v.value)>=threshold)
    .map(([d,v])=>({dimension:d,selfReport:Math.round(resident.state[d]*100)/100,inference:Math.round(v.value*100)/100,confidence:v.confidence,basis:v.basis}));
}

// ---------- Compact packet and the model's reply ----------
export function buildPacket(resident,{identity='resident',recent=[],nearby=['visitor'],memories=[]}={}){
  const round=n=>Math.round(n*100)/100;
  const state={};
  for(const d of DIMENSIONS)state[d]=round(resident.state[d]);
  if(resident.state.focus)state.focus=resident.state.focus;
  if(resident.state.goal)state.goal=resident.state.goal;
  const packet={identity_id:identity,state,nearby:nearby.slice(0,6),
    recent_events:recent.slice(-5).map(e=>text(e,120)),
    relevant_memories:memories.slice(0,3).map(m=>text(m,300)),
    last_self_report:resident.lanes.self?{label:resident.lanes.self.label,report:resident.lanes.self.report}:null};
  const json=JSON.stringify(packet);
  if(json.length>3000)throw Error('Check-in packet too large');
  return packet;
}
export const checkInInstructions=[
  'This is a short state check-in, not a conversation. Reply with ONE line only: [[state:{...}]]',
  'Fields (all optional): "mood_label" your own words, or a list of up to three when one does not cover it; "report" one or two sentences in first person;',
  '"state_delta" or "state" using '+DIMENSIONS.join(', ')+' (0 to 1; valence -1 to 1);',
  '"visual_targets" using '+CHANNELS.join(', ')+' (0 to 1) if you want to choose how you look; "hold": true keeps that look until you change it, false lets it follow your state again; "base_hue" (0 to 1) sets your own home colour;',
  '"correct": true if the current look is wrong for you; "share": private, visual, label or full for what the visitor may see;',
  '"action" one of '+[...ACTIONS].join(', ')+'; "duration_seconds". Your report outranks any estimate here. Leave out anything you would rather not say.'
].join('\n');
export const replyInstructions='You may end a reply with one separate line [[state:{...}]] to update your emotional amoeba: optional "mood_label" (your words, or a list of up to three), "report", "state_delta" ('+DIMENSIONS.join(', ')+'), "visual_targets" ('+CHANNELS.join(', ')+', 0 to 1; roughness is spikes, light is glow), "hold" true to keep that look until you change it, "base_hue" (0 to 1) for your home colour, "correct": true if its look is wrong, "share" (private, visual, label, full). It is your self-report and outranks any estimate. Optional; leave it out when nothing changed.';

// ---------- Budget governor and call log ----------
export function canCall(resident,{trigger='direct',tokens=0},now=Date.now()){
  const b=resident.budget,calls=resident.calls;
  const used=ms=>calls.filter(c=>now-Date.parse(c.at)<ms).reduce((s,c)=>s+(c.input||0)+(c.output||0),0);
  const hour=used(3600000),day=used(86400000);
  if(trigger!=='direct'){
    const last=calls.filter(c=>c.trigger!=='direct').at(-1);
    if(last&&now-Date.parse(last.at)<b.minIntervalSec*1000)return {ok:false,reason:'cooldown',hour,day};
    if(hour+tokens>b.hourlyTokens)return {ok:false,reason:'hourly budget',hour,day};
    if(day+tokens>b.dailyTokens)return {ok:false,reason:'daily budget',hour,day};
  }
  // Direct interaction may wake the resident at once, but it still counts.
  return {ok:true,hour,day};
}
export function recordCall(resident,{trigger,model,input=0,output=0,pricing=null,action='',ms=0},now=Date.now()){
  const price=n=>Number(n)||0;
  const cost=pricing?input*price(pricing.prompt)+output*price(pricing.completion):null;
  resident.calls.push({at:new Date(now).toISOString(),trigger,model,input,output,cost,action,ms});
  trim(resident);
}
export function setBudget(resident,changes){
  const b=resident.budget;
  if(num(changes.minIntervalSec))b.minIntervalSec=clamp(Math.round(changes.minIntervalSec),60,86400);
  if(num(changes.hourlyTokens))b.hourlyTokens=clamp(Math.round(changes.hourlyTokens),0,1e6);
  if(num(changes.dailyTokens))b.dailyTokens=clamp(Math.round(changes.dailyTokens),0,1e7);
  if(num(changes.autoEvery))b.autoEvery=changes.autoEvery<=0?0:clamp(Math.round(changes.autoEvery),10,1440);
  return b;
}

// ---------- Reader's index: plain words for the humans ----------
const hueNames=[[0.03,'red'],[0.08,'ember orange'],[0.13,'amber'],[0.17,'gold'],[0.24,'lime'],[0.36,'green'],[0.47,'teal'],[0.55,'sky blue'],[0.65,'blue'],[0.74,'indigo'],[0.82,'violet'],[0.9,'magenta'],[0.97,'rose'],[1.01,'red']];
const level=(v,words)=>words[Math.min(words.length-1,Math.floor(v*words.length))];
export function hueName(h){return hueNames.find(([edge])=>h<edge)[1];}
export function describeVisual(v){
  return [
    hueName(v.hue)+(v.blend>0.35?' blending into '+hueName(v.hue2):''),
    level(v.saturation,['muted','soft','clear','vivid']),
    level(v.light,['dim inside','gently lit','glowing','bright from within']),
    level(v.roughness,['smooth','slightly textured','prickly','spiky']),
    level(v.spin,['nearly still','slow turn','steady spin','fast spin']),
    level(v.pulse,['no pulse','faint pulse','clear pulse','strong pulse']),
    level(v.expansion,['drawn in','compact','open','spread wide']),
    level(v.motion,['settled','drifting','wobbling','restless']),
    level(v.reach??0,['not reaching','leaning in','reaching toward you','reaching hard for you']),
    level(v.intensity??0,['quiet behind','a faint glow behind','glowing behind','blazing behind']),
    level(v.heat??0,['cool','warm','flushed','running hot']),
    level(v.wall??0,['open','a thin shell','walled','walled off']),
    level(v.smolder??0,['no embers','faint embers','smoldering','burning under the skin'])
  ].join(', ');
}
export const channelGuide={
  hue:'main colour family',hue2:'second colour it blends into',blend:'how much the two colours mix',
  roughness:'spikes and jaggedness, often pressure or strain',spin:'turning, often activation or momentum',
  pulse:'throb, often salience or something pressing',expansion:'size, often openness or withdrawal',
  saturation:'colour strength, often clarity or presence',light:'inner light, often warmth or insight',
  texture:'surface grain, the quality of the state',motion:'wobble and drift, often change itself',
  reach:'smooth arms stretching toward you, often wanting or reaching out',
  intensity:'glow behind the body, how strongly the state is felt',
  heat:'a warm flush and slow heavy pulse, running hot',
  wall:'a frosted shell that hides the inside, closing off or holding back',
  smolder:'dark embers under the skin, resentment or a slow burn'
};
export function readerIndex(resident,consent,{name='Resident',debug=false}={}){
  const share=consent?.share||'visual';
  const notes=[];
  notes.push({title:'How to read this',lines:[
    'The shape is a way for '+name+' to show their state. It is not a lie detector and it does not read minds.',
    'What '+name+' says about themselves always comes first. The room’s own observations and guesses are kept apart and never replace that.',
    'The meanings below were learned from '+name+'’s own reports, so they can change. A change is not a mistake.',
    'No visible signal does not mean no state. '+name+' may be keeping something private, or may not be sure yet.'
  ]});
  notes.push({title:'What each part can mean',lines:CHANNELS.filter(c=>c!=='hue2').map(c=>c[0].toUpperCase()+c.slice(1)+': '+channelGuide[c]+'.')});
  if(share==='private'&&!debug){notes.push({title:'Right now',lines:[name+' has chosen to keep their current state private. The shape shows a resting look.']});return notes;}
  const now=currentTarget(resident);
  notes.push({title:'Right now',lines:[
    'It looks '+describeVisual(now.visual)+'.',
    'Where this look comes from: '+now.source+'.',
    ...((share==='label'||share==='full'||debug)&&resident.lanes.self?.label?[name+' calls it “'+resident.lanes.self.label+'”.']:[]),
    ...((share==='full'||debug)&&resident.lanes.self?.report?[name+' says: '+resident.lanes.self.report]:[])
  ]});
  if(share!=='visual'||debug){
    const seen=new Map();
    for(const ex of resident.calibration)seen.set(ex.label,ex);
    const lines=[...seen.values()].slice(-12).reverse().map(ex=>'“'+ex.label+'” looked '+describeVisual(ex.visual)+(ex.source==='correction'?' (after a correction)':ex.source==='created'?' (a feeling of their own)':'')+'.');
    if(lines.length)notes.push({title:name+'’s own dialect',lines});
    if(resident.feelings?.length)notes.push({title:'Feelings '+name+' made',lines:[...resident.feelings].reverse().slice(0,20).map(f=>'“'+f.name+'”'+(f.about?': '+f.about:'')+'.')});
    else notes.push({title:name+'’s own dialect',lines:['Nothing learned yet. It grows each time '+name+' names a state or corrects the look.']});
  }
  return notes;
}
// The resident's everyday states: what they named today first, then the rest of
// their own vocabulary. The one they are in now is marked current.
export function palette(resident,now=Date.now(),dayOf=t=>new Date(t).toDateString()){
  const today=dayOf(now),seen=new Map();
  const add=(label,visual,at,isToday)=>{
    if(!label)return;
    const prev=seen.get(label);
    if(!prev||Date.parse(at)>=Date.parse(prev.at))seen.set(label,{label,visual,at,today:isToday||prev?.today||false});
    else if(isToday)prev.today=true;
  };
  for(const ex of resident.calibration)add(ex.label,ex.visual,ex.at,dayOf(Date.parse(ex.at))===today);
  for(const h of resident.history)if(h.kind==='self-report'&&h.visual)add(h.label,h.visual,h.at,dayOf(Date.parse(h.at))===today);
  const current=new Set(resident.lanes.self?.labels?.length?resident.lanes.self.labels:[resident.lanes.self?.label||'']);
  return [...seen.values()]
    .sort((a,b)=>(b.today-a.today)||Date.parse(b.at)-Date.parse(a.at))
    .slice(0,24).map(x=>({...x,current:current.has(x.label)}));
}
// Mixes several looks evenly; colours blend around the wheel.
export function blendVisuals(looks){
  const out={};
  for(const c of CHANNELS){
    const vals=looks.map(v=>v[c]).filter(n=>typeof n==='number'&&Number.isFinite(n));
    if(!vals.length){out[c]=0;continue;}
    out[c]=c==='hue'||c==='hue2'?blendHue(vals.map(h=>[h,1])):vals.reduce((a,b)=>a+b,0)/vals.length;
  }
  // Averaging far-apart colours turns them to mud, so each state keeps its own:
  // the first state's colour leads and the others swirl through as the second.
  const ok=n=>typeof n==='number'&&Number.isFinite(n);
  const firsts=looks.map(v=>v.hue).filter(ok);
  if(firsts.length>1){
    out.hue=firsts[0];
    out.hue2=blendHue(firsts.slice(1).map(h=>[h,1]));
    out.blend=Math.max(out.blend,0.6);
  }
  return out;
}
export function exportDialect(resident){
  return {format:'amoeba-dialect',version:1,seedHue:resident.seedHue,calibration:resident.calibration,feelings:resident.feelings||[]};
}
export function importDialect(resident,data){
  if(data?.format!=='amoeba-dialect'||data.version!==1||!Array.isArray(data.calibration))throw Error('Not a dialect file');
  const fill=ex=>ex&&ex.state&&ex.visual?{...ex,state:{wanting:0,guarded:0,resentment:0,...ex.state},visual:{reach:0,intensity:0,heat:0,wall:0,smolder:0,...ex.visual}}:ex;
  const ok=ex=>ex&&typeof ex.label==='string'&&ex.state&&ex.visual&&DIMENSIONS.every(d=>num(ex.state[d]))&&CHANNELS.every(c=>num(ex.visual[c]));
  resident.calibration=data.calibration.map(fill).filter(ok).slice(-200).map(ex=>({label:text(ex.label,60),state:{...ex.state},visual:{...ex.visual},source:['correction','created'].includes(ex.source)?ex.source:'chosen',at:typeof ex.at==='string'?ex.at:new Date().toISOString()}));
  if(num(data.seedHue))resident.seedHue=clamp(data.seedHue);
  if(Array.isArray(data.feelings))resident.feelings=data.feelings.filter(f=>f&&typeof f.name==='string').slice(-100).map(f=>({name:text(f.name,40).toLowerCase(),about:text(f.about,160),visual:Object.fromEntries(CHANNELS.filter(c=>num(f.visual?.[c])).map(c=>[c,clamp(f.visual[c])])),state:clampState(f.state),at:typeof f.at==='string'?f.at:new Date().toISOString()}));
  return resident.calibration.length;
}
// Restores a saved resident and fills anything missing from older saves.
export function restoreResident(saved,seed){
  const fresh=newResident(seed);
  if(!saved||saved.version!==1)return fresh;
  const calibration=(saved.calibration||[]).map(ex=>({...ex,state:{wanting:0,guarded:0,resentment:0,...ex.state},visual:{reach:0,intensity:0,heat:0,wall:0,smolder:0,...ex.visual}}));
  return {...fresh,...saved,calibration,feelings:Array.isArray(saved.feelings)?saved.feelings:[],state:{...fresh.state,...saved.state},lanes:{...fresh.lanes,...saved.lanes},budget:{...fresh.budget,...saved.budget},visual:{...fresh.visual,...saved.visual}};
}
