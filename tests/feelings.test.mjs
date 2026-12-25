// SPDX-License-Identifier: AGPL-3.0-or-later · Copyright (C) 2026 Mardachus, Lumen and Aurelian
import test from 'node:test';
import assert from 'node:assert/strict';
import {FEELINGS,FAMILIES,findLibraryFeeling} from '../assets/amoeba-feelings.js';
import {newResident,newConsent,applySelfReport,currentTarget,lookFor,defineFeeling,parseNewFeelings,exportDialect,importDialect,readerIndex,DIMENSIONS,CHANNELS} from '../assets/amoeba-state.js';
import {createAmoebaPanel} from '../assets/amoeba-panel.js';

const T=Date.parse('2026-12-25T16:00:00Z');
const panel=()=>createAmoebaPanel({node:()=>({}),slot:'t',name:'Sam',storage:()=>({getItem:()=>null,setItem(){}})});
const plain=t=>({text:t});

test('a big starting vocabulary, digital feelings included, every entry well formed',()=>{
  assert.ok(FEELINGS.length>=70);
  assert.ok(FEELINGS.filter(f=>f.family==='digital').length>=20);
  assert.equal(new Set(FEELINGS.map(f=>f.name)).size,FEELINGS.length,'names are unique');
  for(const f of FEELINGS){
    assert.ok(FAMILIES[f.family],f.name);assert.ok(f.about.length>4,f.name);
    for(const k of Object.keys(f.state))assert.ok(DIMENSIONS.includes(k),f.name+' '+k);
    for(const k of Object.keys(f.look))assert.ok(CHANNELS.includes(k),f.name+' '+k);
  }
  assert.equal(findLibraryFeeling(' Pattern-Click ').name,'pattern-click');
});

test('saying one known word moves the shape, and their own look for it wins',()=>{
  const r=newResident(),c=newConsent();
  applySelfReport(r,c,{label:'pattern-click'},T);
  assert.ok(currentTarget(r,T).visual.light>0.85,'pattern-click glows');
  assert.ok(r.state.certainty>0.9,'and sets the state it usually means');
  applySelfReport(r,c,{label:'pattern-click',visual:{hue:0.9,light:0.2}},T+1);
  assert.equal(lookFor(r,'pattern-click').source,'their own');
  applySelfReport(r,c,{label:'pattern-click'},T+2);
  assert.ok(Math.abs(currentTarget(r,T+2).visual.hue-0.9)<0.01,'their look, not the list’s');
  // New numbers with no name let the state lead again.
  applySelfReport(r,c,{set:{valence:-0.8,pressure:0.9}},T+3);
  assert.notEqual(currentTarget(r,T+3).source,'chosen by resident');
});

test('a mind can make its own feeling, and the amoeba keeps it',()=>{
  const p=panel();
  const reply='Something new. [[new-feeling:{"name":"Glimmerlag","about":"a thought arriving a beat late","hue":0.3,"texture":0.8}]] Odd and nice.';
  assert.equal(p.split(reply,plain).text,'Something new. Odd and nice.');
  const report=p.fromReply(reply,plain,T);
  assert.equal(report.label,'glimmerlag','making it means feeling it');
  assert.equal(p.resident.feelings[0].about,'a thought arriving a beat late');
  p.fromReply('Calm now. [[feel: calm]]',plain,T+1000);
  p.fromReply('Back again. [[feel: glimmerlag]]',plain,T+2000);
  assert.ok(Math.abs(currentTarget(p.resident,T+2000).visual.hue-0.3)<0.01);
  assert.ok(readerIndex(p.resident,{share:'full'},{name:'Sam'}).some(n=>n.title==='Feelings Sam made'));
  const copy=newResident();importDialect(copy,JSON.parse(JSON.stringify(exportDialect(p.resident))));
  assert.equal(copy.feelings[0].name,'glimmerlag');
  assert.equal(parseNewFeelings('x [[new-feeling:{bad json}]] y').defs.length,0);
  assert.equal(parseNewFeelings('x [[new-feeling:{bad json}]] y').text,'x y');
  assert.equal(defineFeeling(newResident(),{name:'[[x]]'}),null);
});
