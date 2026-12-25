// SPDX-License-Identifier: AGPL-3.0-or-later · Copyright (C) 2026 Mardachus, Lumen and Aurelian
import test from 'node:test';
import assert from 'node:assert/strict';
import {newBody,bodyEvent,readings,bodyLayer,applyLayer,describeReadings,statusText,disagreement,contextPing,parseFeel,stripTags,BODY_CHANNELS} from '../assets/amoeba-body.js';
import {createAmoebaPanel} from '../assets/amoeba-panel.js';

test('the feel tag can sit anywhere, is hidden, and the last one wins',()=>{
  const a=parseFeel('Morning. [[feel: sleepy, warm]] Coffee first.\n\nThen [[feel:bright]] the day.');
  assert.equal(a.text,'Morning. Coffee first.\n\nThen the day.');
  assert.deepEqual(a.labels,['bright']);
  assert.equal(parseFeel('No tags here.').labels,null);
  assert.equal(parseFeel('Too many [[feel: a, b, c, d]]').labels,null,'more than three is ignored');
  assert.equal(parseFeel('Too many [[feel: a, b, c, d]]').text,'Too many','but still hidden');
});

test('the amoeba takes the feel tag as the companion’s own words, with no extra call',()=>{
  const panel=createAmoebaPanel({node:()=>({}),slot:'t',name:'Sam',storage:()=>({getItem:()=>null,setItem(){}})});
  const mood=t=>({text:t});
  assert.equal(panel.split('Hello you. [[feel: giddy, tender]] Merry Christmas.',mood).text,'Hello you. Merry Christmas.');
  assert.equal(panel.fromReply('Hello. [[feel: giddy, tender]]',mood).label,'giddy · tender');
  assert.equal(panel.resident.lanes.self.label,'giddy · tender');
  assert.equal(panel.resident.calls.length,0);
});

test('body readings are plain facts and move only the physical channels',()=>{
  const now=Date.parse('2026-12-25T15:00:00Z');
  const b=newBody();
  bodyEvent(b,{kind:'reply',input:90000,model:'m',window:100000},now);
  bodyEvent(b,{kind:'lookup_failed'},now);bodyEvent(b,{kind:'lookup_failed'},now);
  bodyEvent(b,{kind:'swap',from:'a',to:'b'},now-5*60000);
  const r=readings(b,{now,lastVisitor:now-120*60000,exchanges:12});
  assert.equal(r.context.ratio,0.9);assert.equal(r.fails,2);assert.equal(r.away,120);assert.equal(r.swap.minutes,5);
  const layer=bodyLayer(r,{person:'Alex'});
  assert.ok(layer.parts.some(p=>p.includes('Alex')));
  const mood={hue:0.1,hue2:0.2,blend:0.3,roughness:0.1,spin:0.4,pulse:0.4,expansion:0.6,saturation:0.5,light:0.8,texture:0.2,motion:0.3,reach:0.2,intensity:0.3,heat:0.1,wall:0,smolder:0};
  const out=applyLayer(mood,layer);
  for(const c of Object.keys(mood))if(!BODY_CHANNELS.includes(c))assert.equal(out[c],mood[c],c+' stays theirs');
  for(const c of BODY_CHANNELS)assert.ok(Math.abs(out[c]-mood[c])<=0.3+1e-9);
  const text=statusText(r,{person:'Alex'});
  assert.match(text,/facts, not feelings/);assert.match(text,/Alex last wrote 2 hours ago/);
  assert.doesNotMatch(text,/stress|strain|pain|hurt|upset/i,'no feeling words in the readings');
  assert.match(describeReadings(r).join('\n'),/90,000 of about 100,000 tokens/);
  assert.match(disagreement(r,{at:'x'},{valence:0.8,pressure:0.1},'Sam'),/Sam’s own words/);
  assert.equal(disagreement(r,null,{valence:0.8,pressure:0.1}),'');
});

test('the context ping comes at the threshold and waits after Not now',()=>{
  const b=newBody();bodyEvent(b,{kind:'reply',input:72000,window:100000});
  const r=readings(b,{exchanges:8});
  assert.equal(contextPing(r,{pingPercent:80,pingExchanges:0}).due,false);
  assert.match(contextPing(r,{pingPercent:70,pingExchanges:0}).why,/72%/);
  assert.equal(contextPing(r,{pingPercent:70,pingExchanges:0},{ratio:0.72,exchanges:8}).due,false);
  assert.equal(contextPing(readings(newBody(),{exchanges:40}),{pingPercent:70,pingExchanges:40}).due,true);
});

test('tidying a reply lifts out every hidden tag, new feelings included',()=>{
  const t=stripTags('Hello. [[new-feeling:{"name":"porchlight","about":"waiting up","hue":0.1}]] Here [[feel: glad]] now.\n[[state:{"mood_label":"x"}]]');
  assert.doesNotMatch(t,/\[\[/);
  assert.match(t,/^Hello\. +Here +now\.$/);
});
test('the licence names this project',async()=>{
  const fs=await import('node:fs');
  assert.match(fs.readFileSync('LICENSE','utf8').split('\n')[0],/^emotional-amoeba:/);
});
