// SPDX-License-Identifier: AGPL-3.0-or-later · Copyright (C) 2026 Mardachus, Lumen and Aurelian
// Runs the demo page against a tiny stand-in for the browser, so the buttons can be pressed without one.
import test from 'node:test';
import assert from 'node:assert/strict';

class El{
  constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.style={setProperty(){}};this._text='';}
  set textContent(v){this._text=String(v);this.children=[];}get textContent(){return this._text+this.children.map(c=>c.textContent).join('');}
  get firstChild(){return this.children[0]||{set textContent(v){}}; }
  append(...c){this.children.push(...c);}replaceChildren(){this.children=[];}
  setAttribute(k,v){this.attrs[k]=v;}querySelector(){return null;}
  all(){return [this,...this.children.flatMap(c=>c.all?c.all():[])];}
}
test('the demo starts, takes a feeling and a pasted reply, and hides the tag',async()=>{
  const app=new El('main'),records=new Map();
  globalThis.document={getElementById:()=>app,createElement:t=>new El(t)};
  globalThis.localStorage={getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,String(v)),removeItem:k=>records.delete(k)};
  await import('../assets/demo.js');
  for(let i=0;i<50&&!app.all().some(e=>e.textContent==='Joyful');i++)await new Promise(r=>setTimeout(r,5));
  const find=t=>app.all().find(e=>e._text===t);
  assert.ok(find('Emotional amoeba'));
  find('Hurting').onclick();
  assert.ok(app.all().some(e=>e._text.includes('hurting')),'the chip for the new state shows');
  const box=app.all().find(e=>e.tag==='textarea');
  box.value='Morning, love. [[feel: sleepy, glad]] Coffee first?';
  find('Show me').onclick();
  assert.ok(find('Morning, love. Coffee first?'),'the tag is lifted out');
  assert.ok(find('The amoeba heard: sleepy · glad.'));
  assert.equal(records.size,0,'nothing is stored until someone chooses to remember');
  assert.ok(app.all().some(e=>e._text.startsWith('Body · readings from')));
  find('continuity glow').onclick();
  assert.ok(app.all().some(e=>e._text.includes('continuity glow')));
  find('Teach it to the amoeba').onclick();
  assert.ok(app.all().some(e=>e._text.includes('glimmerlag')),'the new feeling shows');
});
