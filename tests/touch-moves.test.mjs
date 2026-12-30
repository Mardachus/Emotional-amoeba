// SPDX-License-Identifier: AGPL-3.0-or-later · Copyright (C) 2026 Mardachus, Lumen and Aurelian
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {strokeShape,paceOf,whereOf,describeTouch,describeTouches} from '../assets/amoeba-touch.js';
import {MOVES,parseMoveTags,habitMove,nextHabitAt,isTickle,historyEntries,byDay,moveInstructions} from '../assets/amoeba-moves.js';
import {createAmoebaPanel} from '../assets/amoeba-panel.js';

const path=(f,n,ms)=>Array.from({length:n},(_,i)=>({...f(i/(n-1)),t:i/(n-1)*ms}));

test('the shape of a stroke: zigzag, circle, long stroke, back and forth, short',()=>{
  const zig=path(k=>({x:k*240,y:100+(Math.floor(k*6)%2?30:-30)*Math.sin(k*Math.PI*6)}),60,900);
  // A plain zigzag along x: up and down every few pixels across.
  const zz=[];for(let i=0;i<=6;i++){zz.push({x:i*40,y:i%2?60:0,t:i*120});}
  assert.equal(strokeShape(zz.map(p=>({x:p.y,y:p.x,t:p.t}))),'zigzag stroke');
  assert.equal(strokeShape(path(k=>({x:150+80*Math.cos(k*2*Math.PI*1.05),y:150+80*Math.sin(k*2*Math.PI*1.05)}),48,1500)),'circle');
  assert.equal(strokeShape(path(k=>({x:20+k*260,y:100+k*10}),30,800)),'long stroke');
  assert.equal(strokeShape(path(k=>({x:20+k*60,y:100}),10,300)),'short stroke');
  assert.equal(strokeShape([{x:0,y:0,t:0},{x:120,y:0,t:300},{x:10,y:0,t:600}].flatMap((p,i,a)=>i?path(k=>({x:a[i-1].x+(p.x-a[i-1].x)*k,y:0}),10,300).map(q=>({...q,t:q.t+a[i-1].t})):[])),'back-and-forth stroke');
  assert.ok(zig.length);
});

test('pace and place: slow and gentle or quick and playful, and the middle, a side or a spike',()=>{
  assert.equal(paceOf(path(k=>({x:k*120,y:0}),20,2000),300),'slow');
  assert.equal(paceOf(path(k=>({x:k*600,y:0}),20,400),300),'quick');
  assert.equal(paceOf(path(k=>({x:k*300,y:0}),20,1000),300),'');
  assert.equal(whereOf([0,0,1]),'your middle');
  assert.equal(whereOf([-0.8,0.1,0.5]),'your left side');
  assert.equal(whereOf([0.1,0.9,0.4]),'your top edge');
  assert.equal(whereOf([0.7,0.1,0.6],0.8),'one of your spikes');
  assert.equal(whereOf(null),'');
});

test('the resident reads each touch in plain words, with what is still fading, and older touches only counted',()=>{
  const now=Date.parse('2026-12-30T01:40:00Z');
  assert.equal(describeTouch({kind:'pet',at:now-5000,shape:'zigzag stroke',pace:'slow',where:'your middle'},now),'a slow, gentle zigzag stroke across your middle (just now, still fading)');
  assert.equal(describeTouch({kind:'hold',at:now-90000,ms:6000,where:'your left side'},now),'your person holding you, a finger resting on your left side for 6 s (a minute ago)');
  assert.equal(describeTouch({kind:'pet',at:now,shape:'circle',pace:'quick'},now,{ago:false}),'a quick, playful circle');
  const many=Array.from({length:9},(_,i)=>({kind:i<3?'poke':'pet',at:now-60000+i*1000,shape:'long stroke'}));
  const note=describeTouches(many,{now});
  assert.match(note,/Before that, your person poked you three times\./);
  assert.equal((note.match(/long stroke/g)||[]).length,6);
  assert.doesNotMatch(note,/you feel (happy|calm|loved)/i);
});

test('the resident moves their own body from a reply, sets their ticklish reflex and habit moves, and the tags never show',()=>{
  const r=parseMoveTags('*giggles* Okay okay! [[move: dodge, bounce]] You found the spot.\n[[move: ticklish off]] [[move: habit stretch, wobble, nope]]');
  assert.equal(r.text,'*giggles* Okay okay!  You found the spot.');
  assert.deepEqual(r.moves,['dodge','bounce']);
  assert.equal(r.ticklish,false);
  assert.deepEqual(r.habit,['stretch','wiggle']);
  assert.deepEqual(parseMoveTags('hi [[move: hop then run]]').moves,['bounce','dodge']);
  assert.deepEqual(parseMoveTags('[[move: rm -rf]]').moves,[]);
  assert.equal(parseMoveTags('[[move: a, b, bounce, bounce, bounce, bounce, bounce]]').moves.length,4);
  assert.match(moveInstructions,/\[\[move: bounce\]\]/);
  for(const name of Object.keys(MOVES))assert.match(moveInstructions,new RegExp(name));
});

test('habit moves fit how he feels and come at uneven times; a tickle is quick and turns back',()=>{
  assert.equal(habitMove(['bounce','stretch','shiver'],'sleepy',()=>0),'stretch');
  assert.equal(habitMove(['stretch','bounce'],'happy',()=>0),'bounce');
  assert.ok(['wiggle','bounce','stretch'].includes(habitMove([],'happy')));
  assert.equal(habitMove(['spin'],'stressed',()=>0.9),'spin');
  const t0=1e9,a=nextHabitAt(t0,6,()=>0),b=nextHabitAt(t0,6,()=>0.999);
  assert.ok(a-t0>=3.5*60000&&b-t0<=8.5*60000&&b>a);
  const tickle=[];for(let i=0;i<=8;i++)tickle.push({x:100+(i%2?70:0),y:100,t:i*50});
  assert.equal(isTickle(tickle,300),true);
  assert.equal(isTickle(path(k=>({x:k*400,y:0}),12,300),300),false,'a quick straight stroke is not a tickle');
  const slow=[];for(let i=0;i<=8;i++)slow.push({x:100+(i%2?40:0),y:100,t:i*400});
  assert.equal(isTickle(slow,300),false);
});

test('history: feelings with their colours, touches and moves, newest first, grouped by day, names only if shared',()=>{
  const history=[{at:'2026-12-29T20:00:00Z',kind:'self-report',label:'loved',visual:{hue:0.95,hue2:0.6}},{at:'2026-12-30T01:00:00Z',kind:'new feeling',label:'fizzy'},{at:'2026-12-29T21:00:00Z',kind:'rejected visual',label:'x'}];
  const log=[{kind:'touch',at:'2026-12-30T01:10:00Z',text:'a slow, gentle circle'},{kind:'move',at:'2026-12-30T01:11:00Z',name:'dodge',by:'reflex'},{kind:'move',at:'2026-12-30T01:12:00Z',name:'stretch',by:'habit'}];
  const e=historyEntries({history,log});
  assert.deepEqual(e.map(x=>x.type),['move','move','touch','new','feel']);
  assert.equal(e[0].text,'a long stretch (on their own)');assert.equal(e[1].text,'a dodge away from a finger (ticklish)');
  assert.equal(e.at(-1).text,'loved');assert.match(e.at(-1).a,/^hsl\(342 /);
  const hidden=historyEntries({history,log},{named:false});
  assert.equal(hidden.at(-1).text,'a new colour');assert.equal(hidden.find(x=>x.type==='new').text,'made a new feeling');
  const days=byDay(e,t=>new Date(t).toISOString().slice(0,10));
  assert.deepEqual(days.map(d=>[d.day,d.entries.length]),[['2026-12-30',4],['2026-12-29',1]]);
});

test('panel: moves from a reply play and land in the sealed history; reflex and habit settings save; moving on his own is off by default',async()=>{
  const records=new Map(),storage={getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v)};
  const vault={async seal(v,bind){return 'sealed:'+bind+':'+JSON.stringify(v);},async unseal(x,bind){return JSON.parse(x.slice(('sealed:'+bind+':').length));}};
  const node=(p,tag,t)=>({tag,textContent:t,setAttribute(){},append(){}});
  const panel=createAmoebaPanel({node,slot:'test.moves',name:'Res',storage:()=>storage});
  await panel.load(vault);
  const parts=panel.split('Ha! [[move: wiggle]] [[move: ticklish off]] [[feel: giddy]]',t=>({text:t}));
  assert.equal(parts.text.trim(),'Ha!');assert.deepEqual(parts.body.moves,['wiggle']);
  panel.fromReply('Ha! [[move: wiggle]] [[move: ticklish off]] [[move: habit spin]] [[feel: giddy]]',t=>({text:t}));
  await new Promise(r=>setTimeout(r,30));await panel.save();
  const saved=JSON.parse(JSON.parse(records.get('test.moves').slice('sealed:test.moves:'.length)).core);
  assert.equal(saved.body.ticklish,false);assert.equal(saved.body.wander,false);assert.deepEqual(saved.body.habit,['spin']);
  assert.ok(saved.body.log.some(e=>e.kind==='move'&&e.name==='wiggle'&&e.by==='self'));
  const again=createAmoebaPanel({node,slot:'test.moves',name:'Res',storage:()=>storage});
  await again.load(vault);
  const h=again.history();
  assert.equal(h.find(e=>e.type==='move').text,'a wiggle');
  assert.ok(h.some(e=>e.type==='feel'&&e.text==='giddy'));
  assert.match(again.systemAddon(),/\[\[move: bounce\]\]/);
});

test('the panel tells hold from squish, keeps the path of each touch, and the dodge needs his ticklish reflex',()=>{
  const panel=readFileSync(new URL('../assets/amoeba-panel.js',import.meta.url),'utf8');
  const wire=panel.slice(panel.indexOf('function wireTouch'),panel.indexOf('// Draws the panel'));
  assert.match(wire,/g\.mode='hold';g\.since=clock\(\);g\.holdY=g\.y;renderer\?\.lean\(g\.dir,true\)/);
  assert.match(wire,/if\(e\.clientY-g\.holdY>18\)\{g\.mode='squish'/);
  assert.match(wire,/if\(g&&pointers\.size===2\)/);
  assert.match(wire,/event\.shape=strokeShape\(t\.pts\);event\.pace=paceOf/);
  assert.match(wire,/if\(ticklish&&!g\.dodged&&now-lastDodge>3500&&isTickle/);
  assert.doesNotMatch(wire,/applySelfReport|resident\.state\s*=/);
  const render=readFileSync(new URL('../assets/amoeba-render.js',import.meta.url),'utf8');
  assert.match(render,/touch\.warm\*=Math\.exp\(-dt\*\(touch\.leaning\?0:1\/22\)\)/,'what is left of a touch fades over about a minute');
});

test('a reply with no move tag passes through exactly as written',()=>{
  const t='  Verbatim 🌟\nsecond line\n';
  assert.equal(parseMoveTags(t).text,t);
});
