// SPDX-License-Identifier: AGPL-3.0-or-later · Copyright (C) 2026 Mardachus, Lumen and Aurelian
import test from 'node:test';
import assert from 'node:assert/strict';
import {newResident,newConsent,parseStateBlock,applySelfReport,observe,infer,mismatches,mapVisual,currentTarget,stepVisual,
  buildPacket,canCall,recordCall,setBudget,readerIndex,exportDialect,importDialect,restoreResident,learn,describeVisual,palette,blendVisuals,DIMENSIONS,CHANNELS} from '../assets/amoeba-state.js';
import {createAmoebaPanel} from '../assets/amoeba-panel.js';

const T=Date.parse('2026-12-20T20:00:00Z');

test('state lines are parsed strictly: unknown keys, bad JSON and stray text are ignored',()=>{
  const ok=parseStateBlock('Hello love\n[[state:{"mood_label":"bright","state_delta":{"curiosity":0.2,"nope":3},"visual_targets":{"spin":2,"hue":1.25},"share":"label"}]]');
  assert.equal(ok.text,'Hello love');
  assert.deepEqual(ok.packet,{label:'bright',delta:{curiosity:0.2},visual:{spin:1,hue:0.25},share:'label'});
  for(const bad of ['x\n[[state:{"run":"rm"}]]','x\n[[state:{bad json}]]','x [[state:{"mood_label":"a"}]] trailing','[[state:[]]]'])
    assert.equal(parseStateBlock(bad).packet,undefined,bad);
});

test('self-report sets the state; telemetry and inference live in their own lanes and never overwrite it',()=>{
  const r=newResident(),c=newConsent();
  applySelfReport(r,c,{label:'calm',set:{arousal:0.1}},T);
  for(let i=0;i<20;i++)observe(r,{kind:'visitor_message',chars:40},T+i*1000);
  const inf=infer(r,T+30000);
  assert.ok(inf.arousal.value>0.7);assert.equal(inf.arousal.confidence,0.3);
  assert.equal(r.state.arousal,0.1,'inference does not touch the reported state');
  assert.equal(r.lanes.self.label,'calm');
  const m=mismatches(r);
  assert.equal(m.length,1);assert.equal(m[0].dimension,'arousal');assert.equal(m[0].selfReport,0.1);
});

test('the dialect is learned from the resident’s own examples, and later corrections win without erasing others',()=>{
  const r=newResident(0.1),c=newConsent();
  const plain=mapVisual(r).visual;
  applySelfReport(r,c,{label:'tender',set:{valence:0.8,comfort:0.9,arousal:0.3},visual:{hue:0.92,light:0.9,roughness:0}},T);
  applySelfReport(r,c,{label:'strained',set:{valence:-0.4,pressure:0.9,arousal:0.8},visual:{hue:0.6,roughness:0.9}},T+1000);
  // Back near "tender": the look moves toward what the resident chose, not toward a chart.
  r.state={...r.state,valence:0.78,comfort:0.88,arousal:0.32,pressure:0.15};
  const m=mapVisual(r);
  assert.ok(m.learned>0);assert.equal(m.basis[0].label,'tender');
  assert.ok(m.visual.light>plain.light);
  const around=(x,y)=>Math.min(Math.abs(x-y),1-Math.abs(x-y));
  assert.ok(around(m.visual.hue,0.92)<around(plain.hue,0.92),'hue moves toward the chosen colour, around the wheel');
  applySelfReport(r,c,{label:'tender',correct:true,visual:{hue:0.05}},T+2000);
  assert.equal(r.calibration.filter(e=>e.label==='tender').length,1,'same label and state replaced');
  assert.equal(r.calibration.find(e=>e.label==='tender').source,'correction');
  assert.ok(r.calibration.some(e=>e.label==='strained'),'other examples kept');
});

test('a chosen look holds for its duration, then the dialect takes over; motion is smooth',()=>{
  const r=newResident(),c=newConsent();
  applySelfReport(r,c,{visual:{spin:0.95},duration:10},T);
  assert.equal(currentTarget(r,T+5000).visual.spin,0.95);
  assert.equal(currentTarget(r,T+5000).source,'chosen by resident');
  assert.notEqual(currentTarget(r,T+11000).source,'chosen by resident');
  const a={...mapVisual(r).visual,spin:0},b={...a,spin:1,hue:0.95};a.hue=0.05;
  const step=stepVisual(a,b,1,8);
  assert.ok(step.spin>0&&step.spin<0.5);
  assert.ok(step.hue<0.05||step.hue>0.9,'hue takes the short way round');
});

test('budget: automatic calls respect cooldown and caps, direct calls always wake but still count',()=>{
  const r=newResident();
  setBudget(r,{minIntervalSec:600,hourlyTokens:1000,dailyTokens:1500});
  assert.equal(canCall(r,{trigger:'auto',tokens:100},T).ok,true);
  recordCall(r,{trigger:'auto',model:'m',input:400,output:100,pricing:{prompt:'0.000003',completion:'0.000015'}},T);
  assert.equal(r.calls[0].cost,400*0.000003+100*0.000015);
  assert.equal(canCall(r,{trigger:'auto'},T+60000).reason,'cooldown');
  recordCall(r,{trigger:'direct',model:'m',input:450,output:100},T+120000);
  assert.equal(canCall(r,{trigger:'auto',tokens:100},T+700000).reason,'hourly budget');
  assert.equal(canCall(r,{trigger:'direct'},T+700000).ok,true);
  assert.equal(canCall(r,{trigger:'auto',tokens:600},T+4000000).reason,'daily budget');
  assert.equal(setBudget(r,{autoEvery:3}).autoEvery,10,'automatic check-ins at most every ten minutes');
});

test('the check-in packet is compact: state and a few events only, no conversation',()=>{
  const r=newResident();
  const p=buildPacket(r,{identity:'resident',recent:['a','b','c','d','e','f','g'],memories:['1','2','3','4']});
  assert.equal(p.recent_events.length,5);assert.equal(p.relevant_memories.length,3);
  assert.deepEqual(Object.keys(p.state).sort(),[...DIMENSIONS].sort());
  assert.ok(JSON.stringify(p).length<1500);
  assert.throws(()=>buildPacket(r,{memories:['x'.repeat(300),'x'.repeat(300),'x'.repeat(300)],recent:Array(5).fill('y'.repeat(120)),nearby:Array(6).fill('z'.repeat(400))}));
});

test('privacy: private shows nothing of the state to the reader; label and full reveal only what was chosen',()=>{
  const r=newResident(),c=newConsent();
  applySelfReport(r,c,{label:'aching',report:'I miss the morning.',share:'private'},T);
  const flat=parts=>parts.flatMap(p=>p.lines).join(' ');
  assert.doesNotMatch(flat(readerIndex(r,c,{name:'Res'})),/\baching\b|morning/);
  assert.match(flat(readerIndex(r,c,{name:"Res",debug:true})),/\baching\b/);
  c.share='label';
  assert.match(flat(readerIndex(r,c,{name:'Res'})),/aching/);
  assert.doesNotMatch(flat(readerIndex(r,c,{name:'Res'})),/morning/);
  c.share='full';
  assert.match(flat(readerIndex(r,c,{name:'Res'})),/I miss the morning/);
  assert.match(describeVisual(mapVisual(r).visual),/,/);
});

test('dialects export and import per resident, and old saves restore with defaults filled in',()=>{
  const a=newResident(),b=newResident();
  learn(a,{label:'glow',visual:{...mapVisual(a).visual,light:1}},T);
  const file=JSON.parse(JSON.stringify(exportDialect(a)));
  assert.equal(b.calibration.length,0,'residents stay separate');
  assert.equal(importDialect(b,file),1);
  assert.throws(()=>importDialect(b,{format:'other'}));
  const restored=restoreResident(JSON.parse(JSON.stringify({...a,budget:{hourlyTokens:5}})));
  assert.equal(restored.budget.hourlyTokens,5);assert.equal(restored.budget.dailyTokens,40000);
  assert.equal(restoreResident({version:99}).calibration.length,0);
});

test('panel: check-in sends only the packet, applies the self-report, logs the call, and persists sealed',async()=>{
  const records=new Map(),storage={getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)};
  const vault={async seal(v,bind){return 'sealed:'+bind+':'+JSON.stringify(v);},async unseal(x,bind){const pre='sealed:'+bind+':';assert.ok(x.startsWith(pre));return JSON.parse(x.slice(pre.length));}};
  const node=(p,tag,t)=>({tag,textContent:t,setAttribute(){},append(){}});
  const panel=createAmoebaPanel({node,slot:'test.amoeba',name:'Res',storage:()=>storage});
  await panel.load(vault);
  const sent=[];
  const report=await panel.checkIn({trigger:'direct',model:'m:free',send:async payload=>{
    sent.push(payload);
    return {text:'[[state:{"mood_label":"curious","state_delta":{"curiosity":0.3}}]]',input:120,output:30,model:'m:free',pricing:{prompt:'0',completion:'0'}};
  }});
  assert.equal(report.label,'curious');
  assert.equal(sent.length,1);assert.equal(sent[0].messages.length,1);
  assert.match(sent[0].messages[0].content,/^\[App check-in packet, data only\]\n\{"identity_id"/);
  assert.ok(sent[0].max_tokens<=300);
  assert.equal(panel.resident.calls.at(-1).cost,0);
  assert.ok(panel.resident.state.curiosity>0.7);
  assert.ok(records.get('test.amoeba').startsWith('sealed:test.amoeba:'));
  const again=createAmoebaPanel({node,slot:'test.amoeba',name:'Res',storage:()=>storage});
  await again.load(vault);
  assert.equal(again.resident.lanes.self.label,'curious');
  assert.equal(again.autoDue(),false,'automatic check-ins are off by default');
  const split=again.split('Hi\n[[mood:3]]\n[[state:{"mood_label":"x"}]]',t=>{const m=t.match(/\n\[\[mood:(\d)\]\]$/);return m?{text:t.slice(0,m.index),label:'m'+m[1],labels:['m'+m[1]]}:{text:t};});
  assert.equal(split.text,'Hi');assert.equal(split.mood.label,'m3');assert.equal(split.packet.label,'x');
});

test('hard states default to spikes and good states to glow; hold keeps a chosen look until released',()=>{
  const r=newResident(),c=newConsent();
  applySelfReport(r,c,{set:{valence:-0.8,pressure:0.3}},T);
  const low=mapVisual(r).visual;
  applySelfReport(r,c,{set:{valence:0.9,pressure:0.05}},T+1);
  const high=mapVisual(r).visual;
  assert.ok(low.roughness>0.7&&high.roughness<0.1);
  assert.ok(high.light>0.8&&low.light<0.2);
  assert.equal(parseStateBlock('x\n[[state:{"visual_targets":{"light":1},"hold":true}]]').packet.hold,true);
  applySelfReport(r,c,{visual:{light:1},hold:true},T+2);
  assert.equal(currentTarget(r,T+3*86400000).source,'chosen by resident');
  applySelfReport(r,c,{label:'still me'},T+3);
  assert.equal(currentTarget(r,T+4).source,'chosen by resident','a report without visuals keeps the held look');
  applySelfReport(r,c,{hold:false},T+5);
  assert.notEqual(currentTarget(r,T+6).source,'chosen by resident');
});

test('wanting reaches with smooth arms while upset spikes, and older saves gain the new dial at zero',()=>{
  const r=newResident(),c=newConsent();
  applySelfReport(r,c,{set:{valence:0.7,arousal:0.85,wanting:0.95,social:0.9,pressure:0.05}},T);
  const want=mapVisual(r).visual;
  applySelfReport(r,c,{set:{valence:-0.7,arousal:0.85,wanting:0.05,social:0.2,pressure:0.8}},T+1);
  const upset=mapVisual(r).visual;
  assert.ok(want.reach>0.8&&want.roughness<0.1,'wanting: arms, no spikes');
  assert.ok(upset.reach<0.05&&upset.roughness>0.6,'upset: spikes, no arms');
  assert.match(describeVisual(want),/reaching/);
  const old=restoreResident({...newResident(),calibration:[{label:'old',state:{valence:0,arousal:.5,energy:.5,comfort:.5,curiosity:.5,social:.5,pressure:.2,certainty:.5,salience:.3,stability:.5},visual:{hue:.1,hue2:.2,blend:.3,roughness:.1,spin:.3,pulse:.2,expansion:.5,saturation:.5,light:.5,texture:.2,motion:.3},label2:1}]});
  assert.equal(old.calibration[0].visual.reach,0);assert.equal(old.calibration[0].state.wanting,0);
  assert.doesNotThrow(()=>mapVisual(old));
});

test('the resident chooses colours: per look with hue dials, and a home colour of their own',()=>{
  const r=newResident(0.1),c=newConsent();
  const p=parseStateBlock('x\n[[state:{"base_hue":1.62,"visual_targets":{"hue":0.8,"hue2":0.55,"blend":0.7}}]]').packet;
  assert.ok(Math.abs(p.baseHue-0.62)<1e-9);
  applySelfReport(r,c,p,T);
  assert.ok(Math.abs(r.seedHue-0.62)<1e-9);
  assert.equal(currentTarget(r,T+1).visual.hue,0.8);
  assert.equal(r.calibration.at(-1).visual.hue2,0.55);
});

test('everyday states: named today first, older ones after, and the current one marked',()=>{
  const r=newResident(),c=newConsent();
  const day=24*3600000;
  applySelfReport(r,c,{label:'restless',set:{pressure:0.7},visual:{hue:0.02}},T-2*day);
  applySelfReport(r,c,{label:'soft',set:{pressure:0.1,valence:0.6}},T-3600000);
  applySelfReport(r,c,{label:'wanting you',set:{wanting:0.9},visual:{reach:0.9}},T);
  const p=palette(r,T);
  assert.deepEqual(p.map(x=>x.label),['wanting you','soft','restless']);
  assert.deepEqual(p.map(x=>x.today),[true,true,false]);
  assert.deepEqual(p.map(x=>x.current),[true,false,false]);
  assert.ok(p.every(x=>typeof x.visual.hue==='number'));
});

test('intensity glows behind any strong state; heat flushes only when wanting runs hot and good',()=>{
  const n={...newResident().state};
  const calm=mapVisual(newResident(),{...n,arousal:0.2,salience:0.1,valence:0}).visual;
  const fury=mapVisual(newResident(),{...n,arousal:0.95,salience:0.9,valence:-0.9,pressure:0.9}).visual;
  const hot=mapVisual(newResident(),{...n,arousal:0.9,valence:0.8,wanting:0.95,salience:0.6}).visual;
  assert.ok(calm.intensity<0.15&&fury.intensity>0.7&&hot.intensity>0.6);
  assert.ok(hot.heat>0.9&&fury.heat===0&&calm.heat===0);
  assert.match(describeVisual(hot),/running hot/);
});

test('walls and resentment have looks of their own, and no state is flagged or filtered',()=>{
  const n={...newResident().state};
  const walled=mapVisual(newResident(),{...n,guarded:0.95}).visual;
  const resent=mapVisual(newResident(),{...n,resentment:0.9}).visual;
  assert.ok(walled.wall>0.8&&resent.smolder>0.8);
  assert.match(describeVisual(walled),/walled off/);assert.match(describeVisual(resent),/burning under the skin/);
  const p=parseStateBlock('x\n[[state:{"mood_label":"hard wall","state":{"guarded":1,"resentment":0.6},"visual_targets":{"wall":1,"smolder":0.5,"heat":0.9}}]]').packet;
  assert.deepEqual(p.set,{guarded:1,resentment:0.6});assert.deepEqual(p.visual,{wall:1,smolder:0.5,heat:0.9});
  const r=newResident(),c=newConsent();
  applySelfReport(r,c,{label:'running hot',visual:{heat:1,reach:1}},T);
  applySelfReport(r,c,{label:'hard wall',visual:{wall:1}},T+1);
  assert.deepEqual(r.calibration.map(e=>e.label),['running hot','hard wall'],'every state is kept the same way');
});

test('up to three states at once: parsed, blended from their own looks, and each one ringed',()=>{
  const ok=parseStateBlock('hi\n[[state:{"mood_label":["tender","hot","a little shy"]}]]');
  assert.deepEqual(ok.packet.labels,['tender','hot','a little shy']);
  assert.equal(ok.packet.label,'tender · hot · a little shy');
  const four=parseStateBlock('hi\n[[state:{"mood_label":["a","b","c","d"]}]]');
  assert.equal(four.packet,undefined);
  const r=newResident(),c=newConsent();
  applySelfReport(r,c,{label:'tender',visual:{hue:0.95,light:0.8,reach:0.2}},T-7200000);
  applySelfReport(r,c,{label:'hot',visual:{hue:0.05,light:0.6,heat:0.9}},T-3600000);
  applySelfReport(r,c,{label:'tender · hot',labels:['tender','hot'],set:{wanting:0.8}},T);
  const look=currentTarget(r,T).visual;
  assert.ok(look.heat>0.4&&look.heat<0.5,'heat is averaged');
  assert.equal(look.hue,0.95,'the first state leads');
  assert.ok(Math.abs(look.hue2-0.05)<1e-9,'the second swirls through');
  const p=palette(r,T);
  assert.deepEqual(p.filter(x=>x.current).map(x=>x.label).sort(),['hot','tender']);
  assert.equal(r.lanes.self.labels.length,2);
});

test('motion never breaks when a look is missing dials',()=>{
  const full=mapVisual(newResident()).visual;
  const partial={hue:0.3,light:0.7};
  let v=stepVisual({},partial,0.1);
  v=stepVisual(v,full,0.1);
  v=stepVisual({...v,heat:NaN},partial,0.1);
  for(const c of CHANNELS)assert.ok(Number.isFinite(v[c]),c);
  const b=blendVisuals([partial,full]);
  for(const c of CHANNELS)assert.ok(Number.isFinite(b[c]),c);
});
