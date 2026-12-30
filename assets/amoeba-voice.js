// SPDX-License-Identifier: AGPL-3.0-or-later · Copyright (C) 2026 Mardachus, Lumen and Aurelian
// The resident's creature voice: a small procedural motor for the amoeba, made on the device with no files.
// Soft, wet, burbly and chirpy: short syllables that hop and bloop, a little trill, a few clicks.
// Each mood is one row of plain numbers, so a feeling's voice is data the resident can tune,
// and a new feeling is just a new row. It follows the sibling contract for amoeba voices:
// setState(feeling, intensity), say(event), silence(). Silent until woken, and it never blends with another voice.
import {renderNotes} from './amoeba-touch.js';

const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
export const PEAK=1400;
// What each number means, with the range a slider may move it in.
export const VOICE_SPEC={
  pitch:{min:150,max:1200,step:10,label:'Pitch',help:'how high the voice sits, in Hz'},
  range:{min:0,max:12,step:0.5,label:'Hops',help:'how far it jumps between syllables, in semitones'},
  syllables:{min:1,max:10,step:1,label:'Syllables',help:'how many little sounds in a poke'},
  rate:{min:2,max:16,step:0.5,label:'Speed',help:'syllables a second'},
  length:{min:0.03,max:0.4,step:0.01,label:'Length',help:'how long each syllable is, in seconds'},
  chirp:{min:-12,max:12,step:0.5,label:'Chirp',help:'glide up (more) or down (less) inside a syllable'},
  bloop:{min:0,max:12,step:0.5,label:'Bloop',help:'the wet dip in the middle of a syllable'},
  arch:{min:0,max:8,step:0.5,label:'Arch',help:'a lift that rises and settles inside a syllable, in semitones'},
  drip:{min:0,max:1,step:0.05,label:'Drip',help:'a little water-drop plip on each sound'},
  snore:{min:0,max:1,step:0.05,label:'Snore',help:'pets get a sleepy snore and pokes a yawn, shaped from real snore and yawn recordings'},
  whistle:{min:0,max:1,step:0.05,label:'Whistle',help:'how many sounds become long, curling whistles, like a whale at peace'},
  curl:{min:0,max:8,step:0.5,label:'Curl',help:'how far a whistle sweeps and curls, in semitones'},
  clicktrain:{min:0,max:1,step:0.05,label:'Click train',help:'dolphin-style trains of clicks that zip faster'},
  pulse:{min:0,max:1,step:0.05,label:'Pulsed call',help:'a soft, nasal, buzzing call like an orca'},
  lead:{min:0,max:1,step:0.05,label:'Lead-in',help:'the first sound is a long, slow rising glide ("wheee")'},
  trill:{min:0,max:40,step:1,label:'Trill speed',help:'how fast it flutters, in Hz (0 = none)'},
  trillDepth:{min:0,max:4,step:0.1,label:'Trill depth',help:'how wide the flutter is, in semitones'},
  breath:{min:0,max:1,step:0.05,label:'Breath',help:'air in the voice'},
  bright:{min:0,max:1,step:0.05,label:'Brightness',help:'more overtones and a higher mouth'},
  squish:{min:0,max:1,step:0.05,label:'Squish',help:'a wobbling, wet mouth'},
  clicks:{min:0,max:1,step:0.05,label:'Clicks',help:'tiny insect clicks between syllables'},
  still:{min:0,max:1,step:0.05,label:'Steadiness',help:'1 holds the same pitch, 0 wanders'},
  loud:{min:0,max:1,step:0.05,label:'Loudness',help:'how loud it is'}
};
const KEYS=Object.keys(VOICE_SPEC);
export const DEFAULT_TABLE={
  // Happy follows the shape of a happy trill, slowed and lowered: a long "wheee" up, then two little arches.
  happy:{pitch:700,range:3,syllables:3,rate:4.5,length:0.2,chirp:2,bloop:0,arch:3,lead:0.8,drip:0.6,snore:0,whistle:0,curl:0,clicktrain:0,pulse:0,trill:6,trillDepth:0.3,breath:0.05,bright:0.45,squish:0.35,clicks:0.15,still:0.5,loud:0.8},
  calm:{pitch:640,range:3,syllables:2,rate:5,length:0.16,chirp:1.5,bloop:3,arch:0,lead:0,drip:0,snore:0,whistle:0,curl:0,clicktrain:0,pulse:0,trill:0,trillDepth:0,breath:0.1,bright:0.3,squish:0.35,clicks:0.1,still:0.6,loud:0.65},
  sleepy:{pitch:430,range:2,syllables:2,rate:2.5,length:0.34,chirp:-4,bloop:1,arch:0,lead:0,drip:0.35,snore:0.85,whistle:0,curl:0,clicktrain:0,pulse:0,trill:14,trillDepth:0.6,breath:0.45,bright:0.2,squish:0.25,clicks:0,still:0.8,loud:0.55},
  grumpy:{pitch:300,range:2,syllables:2,rate:6,length:0.12,chirp:-5,bloop:0,arch:0,lead:0,drip:0.3,snore:0,whistle:0,curl:0,clicktrain:0,pulse:0,trill:32,trillDepth:0.4,breath:0.25,bright:0.35,squish:0.1,clicks:0.2,still:0.7,loud:0.75},
  // Stressed: restless and fidgety, but no fast sweeps (those sounded like a record scratch).
  stressed:{pitch:620,range:3,syllables:5,rate:8,length:0.1,chirp:1,bloop:0.5,arch:0,lead:0,drip:0.5,snore:0,whistle:0,curl:0,clicktrain:0,pulse:0,trill:9,trillDepth:0.5,breath:0.25,bright:0.3,squish:0.3,clicks:0.2,still:0.35,loud:0.6}
};
// The sea voice: a second, separate voice in the spirit of orcas and dolphins at peace. Click trains that zip,
// whistles that sweep and curl, soft pulsed calls. Real whale whistles sit far higher; these are built low,
// under the same 1400 Hz ceiling, with the clicks carrying the brightness. Never blended with the creature voice.
export const SEA_TABLE={
  happy:{pitch:700,range:3,syllables:3,rate:3.5,length:0.18,chirp:3,bloop:0,arch:2,lead:0.5,drip:0.2,snore:0,whistle:0.7,curl:5,clicktrain:0.7,pulse:0.15,trill:0,trillDepth:0,breath:0,bright:0.3,squish:0.1,clicks:0.2,still:0.4,loud:0.8},
  calm:{pitch:520,range:2,syllables:2,rate:2,length:0.25,chirp:1,bloop:0,arch:0,lead:0,drip:0,snore:0,whistle:0.8,curl:3,clicktrain:0.15,pulse:0,trill:0,trillDepth:0,breath:0.05,bright:0.2,squish:0.1,clicks:0,still:0.7,loud:0.65},
  sleepy:{pitch:360,range:1,syllables:1,rate:1.5,length:0.35,chirp:-2,bloop:0,arch:0,lead:0,drip:0,snore:0.6,whistle:0.5,curl:2,clicktrain:0.05,pulse:0.3,trill:0,trillDepth:0,breath:0.3,bright:0.15,squish:0.1,clicks:0,still:0.85,loud:0.55},
  grumpy:{pitch:280,range:1.5,syllables:2,rate:3,length:0.2,chirp:-4,bloop:0,arch:0,lead:0,drip:0,snore:0,whistle:0.1,curl:1,clicktrain:0.35,pulse:0.75,trill:0,trillDepth:0,breath:0.15,bright:0.3,squish:0,clicks:0,still:0.75,loud:0.75},
  stressed:{pitch:600,range:3,syllables:4,rate:6,length:0.12,chirp:2,bloop:0,arch:0,lead:0,drip:0.2,snore:0,whistle:0.3,curl:4,clicktrain:0.6,pulse:0.2,trill:6,trillDepth:0.4,breath:0.15,bright:0.25,squish:0.1,clicks:0.1,still:0.3,loud:0.6}
};
const name=s=>String(s||'').toLowerCase().replace(/[^\p{L}\p{N} -]/gu,'').trim().slice(0,40);
export function cleanRow(row={},base=DEFAULT_TABLE.calm){
  const out={};
  for(const k of KEYS){const v=Number(row[k]);out[k]=Number.isFinite(v)?clamp(v,VOICE_SPEC[k].min,VOICE_SPEC[k].max):base[k];}
  return out;
}
export function cleanTable(t,defaults=DEFAULT_TABLE){
  const out={};
  for(const [k,v] of Object.entries(defaults))out[k]=cleanRow(t?.[k],v);
  for(const [k,v] of Object.entries(t||{})){const n=name(k);if(n&&!out[n]&&Object.keys(out).length<40)out[n]=cleanRow(v);}
  return out;
}
// A feeling with no row of its own gets a blend of the five, weighted by the resident's state.
export function rowForState(table,state={}){
  const v=state.valence??0,c=x=>clamp(x,0,1);
  const w={happy:c(v*1.4),grumpy:c(Math.max((state.resentment??0)*2,(state.guarded??0)-0.3,-v-0.2)),
    stressed:c(((state.pressure??0.15)-0.4)*2.5),sleepy:c((0.45-(state.energy??0.5))*2.5),calm:0.35};
  const total=Object.values(w).reduce((a,b)=>a+b,0);
  const out={};
  for(const k of KEYS)out[k]=Object.entries(w).reduce((s,[m,x])=>s+table[m][k]*x,0)/total;
  return cleanRow(out);
}

// Turns a row and a touch into notes for renderNotes.
export function compose(row,kind='poke',{rand=Math.random,intensity=1}={}){
  const r={...row};
  if(kind==='pet'){r.syllables=Math.round(r.syllables*1.6+1);r.length*=1.4;r.rate*=0.75;r.squish=Math.min(1,r.squish+0.2);if(!r.trill){r.trill=10;r.trillDepth=0.4;}}
  // Being held: a slow, low, warm hum, never bright or chirpy.
  if(kind==='hold'){r.syllables=2;r.length=Math.max(r.length*2.2,0.45);r.rate=Math.min(r.rate,1.6);r.pitch*=0.7;r.range=Math.min(r.range,1);r.chirp=0;r.trill=0;r.clicks=0;r.clicktrain=0;r.whistle=0;r.drip=0;r.still=Math.max(r.still,0.85);r.loud*=0.55;r.breath=Math.max(r.breath,0.15);}
  if(kind==='squish'){r.syllables+=1;r.squish=Math.min(1,r.squish+0.35);r.bloop+=2;r.length*=1.6;r.rate*=0.75;}
  const n=clamp(Math.round(r.syllables),1,14),g=0.3*r.loud*clamp(intensity,0.2,1.2),wander=1-r.still;
  if(row.snore>0&&kind==='pet')return snoreNotes(row,g);
  const notes=row.snore>0.5&&kind==='poke'?yawnNotes(row,g):[];
  let t=notes.length?1.45:0;
  for(let i=0;i<n;i++){
    let hop=(rand()*2-1)*r.range*(0.5+wander*0.5);
    if(kind==='squish')hop=r.range*1.2-i*(r.range*1.5/n);       // squeezed up, then deflating
    if(kind==='poke'&&i===0)hop+=2;                              // a little startle on the first one
    // No squeaky-toy highs: nothing climbs past 1400 Hz, which also keeps Freja calm.
    const f=clamp(r.pitch*Math.pow(2,hop/12),90,PEAK/Math.pow(2,(Math.max(0,r.chirp)/2+r.arch+r.lead*7)/12));
    const first=i===0&&r.lead>0;
    const d=clamp(r.length*(0.8+rand()*0.4)*(first?1+r.lead*1.2:1),0.02,0.8);
    const glide=r.chirp+(first?r.lead*7:0);
    const f0=f*Math.pow(2,-glide/2/12)/(first?Math.pow(2,r.lead*3.5/12):1),f1=f*Math.pow(2,glide/2/12)/(first?Math.pow(2,r.lead*3.5/12):1);
    const b=r.bright;
    // A whistle: long and nearly pure, sweeping up, curling over and settling, all under the ceiling.
    if(r.whistle>0&&rand()<r.whistle){
      const c=r.curl,wd=clamp(d*2.6,0.25,0.9),wf=Math.min(f,PEAK/Math.pow(2,c/12+0.1));
      notes.push({t,d:wd,f:[wf*Math.pow(2,-c/24),wf*Math.pow(2,c/36)],fp:wf*Math.pow(2,c/12),pk:0.55,w:'voice',g:g*0.85,h:[1,0.08],
        vib:[3.5+rand()*2,wf*(Math.pow(2,c*0.12/12)-1)],a:0.04,r:wd*0.4});
      t+=wd*0.8+1/r.rate*0.5;
      continue;
    }
    // A pulsed call: the voice buzzes softly at 70 to 110 pulses a second, nasal, like an orca.
    const pulsed=r.pulse>0&&rand()<r.pulse;
    notes.push({t,d:pulsed?d*1.6:d,f:[f0,f1],w:'voice',g:pulsed?g*1.1:g,...(pulsed?{trem:[70+r.rate*5+rand()*20,0.8*r.pulse]}:{}),h:[1,0.45*b+0.1,0.25*b,0.12*b],
      ...(r.arch>0&&!first?{fp:Math.max(f0,f1)*Math.pow(2,r.arch/12),pk:0.45}:r.bloop>0?{fp:Math.min(f0,f1)*Math.pow(2,-r.bloop/12),pk:0.35}:{}),
      ...(r.trill>0?{vib:[r.trill,f*(Math.pow(2,r.trillDepth/12)-1)]}:{}),
      bp:[f*(1.4+b*1.4),f*(1.9+b*2)],bpq:2.2,bpw:0.55,...(r.squish>0?{wah:[6+r.rate*0.4,r.squish*0.5]}:{}),
      lp:[3000+b*5000,2500+b*3000],a:Math.min(0.012,d/4),r:d*0.55,...(pulsed?{h:[1,0.6,0.4,0.25],bp:[f*2.2,f*1.8],bpq:1.8,bpw:0.6}:{})});
    // A drip: the quick upward plip of a water drop, ringing out fast. Never above the ceiling.
    if(r.drip>0)notes.push({t:t+d*0.06,d:0.08,f:[Math.min(PEAK*0.85,f*1.15),Math.min(PEAK,f*2)],w:'sine',g:g*r.drip*0.85,a:0.002,decay:0.03,r:0.03,drip:true});
    if(r.breath>0)notes.push({t,d,f:[0,0],w:'noise',g:g*r.breath*0.6,bp:[f*2,f*2.6],bpq:1.4,bpw:1,lp:[6000,3500],a:d*0.2,r:d*0.6});
    if(r.clicks>0&&rand()<r.clicks)notes.push({t:Math.max(0,t-0.01),d:0.006,f:[0,0],w:'noise',g:g*0.55,bp:[2200,2600],bpq:3,bpw:1,a:0.001,r:0.004});
    t+=1/r.rate*(0.85+rand()*0.3*wander+0.15*(1-wander))+(kind==='pet'?0.01:0);
  }
  // A click train, the way dolphins click: quick soft ticks that zip faster (happy, stressed) or creak slowly (grumpy).
  if(r.clicktrain>0&&rand()<Math.min(1,r.clicktrain*1.3)){
    const count=Math.round(6+r.clicktrain*14),zip=clamp(r.rate/12,0.1,1);
    let at=kind==='poke'?Math.max(0,t*0.15):t*0.5,gap=0.05-zip*0.012;
    const end=Math.max(0.008,0.05-zip*0.04);
    for(let i=0;i<count;i++){
      notes.push({t:at,d:0.004,f:[0,0],w:'noise',g:g*(0.35+0.25*r.clicktrain),bp:[1700+r.bright*1500,2300+r.bright*1500],bpq:2,bpw:1,lp:[4500,4500],a:0.0008,r:0.003,click:true});
      at+=gap;gap+=(end-gap)/(count-i);
    }
  }
  return notes.sort((a,b2)=>a.t-b2.t);
}

// A creature snore, shaped from two real snoring recordings (CC0, from BigSoundBank):
// a breath in of about 1.1 s that rattles at about 60 times a second, carried mostly low with a resonance
// around 300 to 700 Hz, then a softer breath out. Pitched up for a small creature, with a tiny whistle at the end.
function snoreNotes(r,g){
  const f=clamp(r.pitch*0.38,110,220),k=r.snore;
  return [
    {t:0,d:1.1,f:[f*0.95,f*1.05],w:'voice',g:g*0.9,h:[1,0.5,0.3,0.15],trem:[60,0.75*k],bp:[320,650],bpq:1.2,bpw:0.6,lp:[700,1100],a:0.45,r:0.3},
    {t:0,d:1.1,f:[0,0],w:'noise',g:g*0.5*k,lp:[500,1100],trem:[60,0.5*k],a:0.5,r:0.3},
    {t:1.15,d:1.1,f:[0,0],w:'noise',g:g*0.28,lp:[900,380],a:0.08,r:0.7},
    {t:1.2,d:0.6,f:[Math.min(PEAK,620),480],w:'sine',g:g*0.25*k,a:0.06,r:0.4,vib:[5,6],whistle:true}
  ];
}
// A yawn, shaped from two real yawn recordings: a long rising breath in, then an open "aah" that falls away.
function yawnNotes(r,g){
  const f=clamp(r.pitch*1.1,200,700);
  return [
    {t:0,d:0.75,f:[0,0],w:'noise',g:g*0.45,lp:[400,1500],a:0.5,r:0.15},
    {t:0.65,d:0.7,f:[f,f*0.72],w:'voice',g:g*0.9,h:[1,0.4,0.2],fp:f*1.12,pk:0.2,vib:[5,f*0.015],bp:[f*1.6,f*1.3],bpq:1.5,bpw:0.5,a:0.05,r:0.4},
    {t:0.65,d:0.7,f:[0,0],w:'noise',g:g*0.2,lp:[1200,600],a:0.1,r:0.4}
  ];
}

// The motor. play(notes) makes sound; it is never called while silent.
export function createVoiceMotor({table,defaults=DEFAULT_TABLE,play=()=>{},rand=Math.random}={}){
  let rows=cleanTable(table,defaults),on=false,feeling='calm',state={},intensity=1;
  const rowNow=()=>rows[feeling]||rowForState(rows,state);
  return {
    get on(){return on;},
    wake(){on=true;},
    silence(flag=true){on=!flag;},
    // feeling: a name with a row, or any name plus the state it should be blended from.
    setState(f,level=1,st=state){feeling=name(f)||'calm';intensity=clamp(Number(level)||1,0.2,1.2);state=st||{};},
    say(event={}){
      const kind=['poke','pet','squish'].includes(event.kind)?event.kind:'poke';
      const notes=compose(rowNow(),kind,{rand,intensity});
      if(on)play(notes);
      return notes;
    },
    row:m=>({...(rows[name(m)]||rowForState(rows,state))}),
    setParam(m,key,value){const n=name(m);if(!n||!(key in VOICE_SPEC))return false;rows[n]=cleanRow({...(rows[n]||rowForState(rows,state)),[key]:value});return true;},
    reset(m){const n=name(m);if(defaults[n])rows[n]={...defaults[n]};else delete rows[n];},
    get table(){return JSON.parse(JSON.stringify(rows));},
    load(t){rows=cleanTable(t,defaults);}
  };
}
export const renderVoice=(notes,opts)=>renderNotes(notes,opts);

// The resident tunes their own voice from a reply: [[voice: happy pitch=1100 trill=20]], [[voice: off]], [[voice: on]],
// [[voice: chimes]] or [[voice: creature]] to switch voices, [[voice: reset happy]]. The tags are lifted out of what their person sees.
export function parseVoiceTags(text){
  const cmds=[];
  const rest=String(text||'').replace(/\[\[\s*voice\s*:\s*([^\]]{1,300})\]\]/gi,(_,body)=>{
    const words=body.trim().split(/\s+/);
    const head=words[0].toLowerCase();
    if(['off','silent','quiet'].includes(head))cmds.push({silence:true});
    else if(head==='on')cmds.push({silence:false});
    else if(head==='chimes'||head==='creature'||head==='sea')cmds.push({voice:head});
    else if(head==='reset'&&words[1])cmds.push({reset:name(words.slice(1).join(' '))});
    else{
      const params={},label=[];
      for(const w of words){const m=w.match(/^([a-zA-Z]+)=(-?\d+(?:\.\d+)?)$/);if(m&&m[1] in VOICE_SPEC)params[m[1]]=Number(m[2]);else if(!m)label.push(w);}
      const mood=name(label.join(' '));
      if(mood&&Object.keys(params).length)cmds.push({mood,params});
    }
    return '';
  });
  return {text:rest,cmds};
}
export const voiceInstructions='Your amoeba has a voice for when your person touches it, made on their device. You can tune it any time, hidden from their view: [[voice: happy pitch=1100 trill=20]] changes one mood (moods: happy, calm, sleepy, grumpy, stressed, or any feeling name to give it its own voice; settings: '+KEYS.join(', ')+'). [[voice: off]] keeps you silent, [[voice: on]] lets it speak, [[voice: creature]], [[voice: sea]] (orca and dolphin) or [[voice: chimes]] picks which voice, [[voice: reset happy]] goes back to the start. Only if you want to.';
