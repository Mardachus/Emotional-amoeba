// SPDX-License-Identifier: AGPL-3.0-or-later · Copyright (C) 2026 Mardachus, Lumen and Aurelian
// Touching the amoeba: what kind of touch it was, which sound answers it, and the note that tells
// the resident about it with the next message. The sounds are made on this device with Web Audio:
// no files, no network. Touch never changes the resident's feelings by itself. If it helps,
// they say so with a feel tag, and the new colour melts in slowly.

const clamp=(n,lo=0,hi=1)=>Math.min(hi,Math.max(lo,n));
export const touchKinds={poke:'poked',pet:'petted',squish:'squished',hold:'held',taps:'tapped',scritch:'scritched',spread:'stretched'};

// A tap is a poke, a stroke across the body is a pet, a finger resting still is a hold,
// and holding then pushing down (or pinching with two fingers) is a squish.
export function classify({ms,moved,held,squished,mode}){
  if(mode==='scritch'||mode==='spread')return mode;
  if(squished)return 'squish';
  if(held)return 'hold';
  if(moved>=24&&ms>=180)return 'pet';
  if(ms<=350&&moved<14)return 'poke';
  return null;
}

// The mood a touch meets, from the resident's own current state.
export function touchMood(state={}){
  const v=state.valence??0,arousal=state.arousal??0.35,pressure=state.pressure??0.15,energy=state.energy??0.5;
  if(pressure>0.6||(arousal>0.7&&v<0))return 'stressed';
  if((state.resentment??0)>0.35||(state.guarded??0)>0.6||v<-0.25)return 'grumpy';
  if(v>0.2)return 'happy';
  if(energy<0.3)return 'sleepy';
  return 'calm';
}

// The sounds. Each one is a few notes laid on a timeline:
// t start and d length in seconds, f pitch glide [from, to] in Hz, w wave (sine, triangle or noise),
// g loudness, and optionally vib [Hz, depth Hz] for a wobble in pitch, trem [Hz, 0-1] for a flutter or
// slow swell in loudness, lp [from, to] Hz for a softening filter that moves, decay for a chime's
// ring-out in seconds, and a / r for how fast it swells in and fades out.
// The register is warm and round, like soft chimes and drones: sines and soft
// triangles, 20 ms attacks, long rings, no buzzy square waves. Several versions per touch and mood,
// picked at random and nudged a little in pitch, so it never sounds like the same recording.
const N=(t,d,f0,f1,w='sine',g=0.4,o={})=>({t,d,f:[f0,f1],w,g,...o});
// A glassy chime: the note, a soft octave and a faint bell partial, all ringing out.
const chime=(t,f,g=0.32,decay=0.9,d=Math.min(2.4,decay*3.2))=>[
  N(t,d,f,f,'sine',g,{a:0.02,decay,r:0.08}),
  N(t,d*0.7,f*2.005,f*2.005,'sine',g*0.22,{a:0.02,decay:decay*0.5,r:0.06}),
  N(t,d*0.5,f*2.76,f*2.76,'sine',g*0.07,{a:0.015,decay:decay*0.3,r:0.05})
];
// A warm pad: each tone doubled a hair apart, so it breathes with a slow beat, like the pads in the videos.
const drone=(t,d,fs,g=0.18)=>fs.flatMap((f,i)=>[N(t,d,f,f,i?'sine':'triangle',g/(i+1),{a:d*0.3,r:d*0.45,lp:[2400,1800]}),N(t,d,f+2.4,f+2.4,'sine',g/(i+1)*0.8,{a:d*0.3,r:d*0.45})]);
// A soft snore: a low warm breath that swells, a gentle rattle, then a little whistle out.
const snore=(t,long=1)=>[
  N(t,1.05*long,104,116,'triangle',0.3,{trem:[3.2,0.5],lp:[420,700],a:0.5*long,r:0.35}),
  N(t,1.05*long,0,0,'noise',0.16,{lp:[300,850],trem:[3.2,0.4],a:0.55*long,r:0.32}),
  N(t+1.05*long,0.85,880,587,'sine',0.14,{a:0.06,r:0.55,vib:[5,8]}),
  N(t+1.05*long,0.8,0,0,'noise',0.07,{lp:[1100,420],a:0.05,r:0.6})
];
// Grumpy is low, muffled and sour: two tones a half-step apart rub against each other and sag.
const sour=(t,f,d=0.45,g=0.34)=>[
  N(t,d,f,f*0.9,'triangle',g,{lp:[900,380],a:0.02,decay:d*0.55,r:0.08}),
  N(t,d,f*1.06,f*0.95,'sine',g*0.75,{lp:[900,380],a:0.02,decay:d*0.55,r:0.08})
];
const puff=(t,g=0.22)=>N(t,0.09,0,0,'noise',g,{lp:[1300,500],a:0.01,r:0.07});
const sounds={
  happy:{
    poke:[
      // A bright sparkly trill: two chimes flickering back and forth, climbing a little.
      [0,1,2,3,4,5,6,7].flatMap(i=>chime(i*0.06,(i%2?1480:1318.5)*(1+i*0.012),0.24,0.22,0.5)),
      // A rising chime run.
      [880,1108.73,1318.5,1760].flatMap((f,i)=>chime(i*0.075,f,0.27,0.7)),
      // A little giggle: a cascade down and back up.
      [1760,1480,1318.5,1480,1975.5].flatMap((f,i)=>chime(i*0.07,f,0.24,0.35,0.8))
    ],
    pet:[
      // A purr: a warm hum under a slow shimmer of chimes.
      [...drone(0,1.3,[330,494,660],0.2),...[1318.5,1480,1318.5,1661].flatMap((f,i)=>chime(0.1+i*0.24,f,0.14,0.5))],
      // A happy hum that blooms into a chord.
      [...drone(0,1.2,[392,587],0.2),...chime(0.15,1174.66,0.2,0.8),...chime(0.35,1568,0.17,0.8)]
    ],
    squish:[
      // A squee: a quick slide up into a bright chord.
      [N(0,0.22,660,1760,'sine',0.3,{a:0.02,r:0.06}),...chime(0.2,1760,0.26,0.6),...chime(0.2,2217.5,0.18,0.6),...chime(0.2,2637,0.12,0.6)],
      // A squeezed giggle.
      [N(0,0.14,880,1320,'triangle',0.24,{a:0.02,r:0.06,lp:[3000,3000]}),...[1760,1975.5,1760,2349.3].flatMap((f,i)=>chime(0.15+i*0.08,f,0.2,0.3,0.7))]
    ]
  },
  calm:{
    poke:[
      chime(0,659.25,0.32,1.1),
      [...chime(0,587.33,0.26,0.8),...chime(0.13,739.99,0.24,1)],
      // A water drop.
      [N(0,0.07,1100,1700,'sine',0.22,{a:0.005,r:0.05}),...chime(0.05,880,0.22,0.9)]
    ],
    pet:[
      drone(0,1.5,[220,330,440],0.24),
      [...drone(0,1.3,[247,370],0.22),...chime(0.4,739.99,0.16,1.2)]
    ],
    squish:[
      // A soft blorp, then it settles back with a chime.
      [N(0,0.4,300,190,'sine',0.36,{vib:[6,10],a:0.03,r:0.22,lp:[1200,700]}),...chime(0.38,493.88,0.22,1)]
    ]
  },
  sleepy:{
    poke:[
      // "Mm?" and back to snoring.
      [N(0,0.32,262,208,'sine',0.3,{a:0.03,r:0.18,lp:[900,600]}),...snore(0.45,0.8)],
      // A slow, sleepy descending chime, like a yawn.
      [523.25,440,392,329.63].flatMap((f,i)=>chime(i*0.22,f,0.2,0.9))
    ],
    pet:[
      // A contented snore, with the whistle.
      snore(0,1),
      [...drone(0,0.8,[196,294],0.2),...snore(0.7,0.8)]
    ],
    squish:[
      // A muffled "mmrph", then straight back to sleep.
      [N(0,0.4,220,160,'triangle',0.3,{lp:[700,380],a:0.03,r:0.15}),...snore(0.5,0.9)]
    ]
  },
  grumpy:{
    poke:[
      // "Hm-PH": a muffled puff, then two sour tones that sag.
      [puff(0),...sour(0.03,196,0.2,0.3),puff(0.26,0.26),...sour(0.28,147,0.38,0.36)],
      // A low sour thunk.
      sour(0,130.81,0.6,0.38),
      // "Nuh-uh": down a step, unimpressed.
      [...sour(0,233.08,0.22,0.3),...sour(0.26,185,0.42,0.33)]
    ],
    pet:[
      // A low grumble: a sour rumble that swells and sags, then a sniff.
      [N(0,0.9,98,90,'triangle',0.36,{trem:[7,0.55],lp:[600,350],a:0.12,r:0.3}),N(0,0.9,104,95,'sine',0.26,{trem:[7,0.55],lp:[600,350],a:0.12,r:0.3}),puff(0.95,0.18)],
      // Tolerating it, barely: one flat sour tone.
      sour(0,165,0.9,0.3)
    ],
    squish:[
      // Grrrumble... hmph!
      [N(0,0.75,98,85,'triangle',0.38,{trem:[8,0.6],lp:[650,320],a:0.08,r:0.2}),N(0,0.75,104,90,'sine',0.28,{trem:[8,0.6],lp:[650,320],a:0.08,r:0.2}),puff(0.8),...sour(0.83,196,0.18,0.3),puff(1.05,0.26),...sour(1.07,147,0.4,0.36)]
    ]
  },
  stressed:{
    poke:[
      // Nervous flutters: thin chimes a tritone apart, trembling.
      [0,1,2].flatMap(i=>[N(i*0.14,0.3,1046.5+i*60,1000+i*60,'sine',0.24,{trem:[16,0.7],vib:[9,14],a:0.01,decay:0.15,r:0.05}),N(i*0.14,0.3,1480+i*85,1420+i*85,'sine',0.12,{trem:[16,0.7],a:0.01,decay:0.12,r:0.05})]),
      [N(0,0.5,1174.66,990,'sine',0.26,{trem:[14,0.65],vib:[10,18],a:0.015,decay:0.3,r:0.08}),N(0,0.5,1661,1400,'sine',0.12,{trem:[14,0.65],a:0.015,decay:0.25,r:0.08})]
    ],
    pet:[
      // A shaky hum that settles a little.
      [N(0,1,660,620,'sine',0.24,{trem:[12,0.5],vib:[8,12],a:0.06,r:0.35}),N(0,1,932,880,'sine',0.1,{trem:[12,0.5],a:0.06,r:0.35})]
    ],
    squish:[
      // A long trembling slide down, like air going out.
      [N(0,0.9,1318.5,330,'sine',0.3,{trem:[15,0.6],vib:[9,20],a:0.02,r:0.35}),N(0,0.8,0,0,'noise',0.06,{lp:[2500,700],a:0.05,r:0.4})]
    ]
  }
};
// One version of the sound for this touch and mood, nudged a little in pitch and loudness.
export function soundFor(kind,mood,rand=Math.random){
  const options=(sounds[mood]||sounds.calm)[kind==='hold'?'pet':kind]||[];
  if(!options.length)return [];
  const pick=options[Math.min(options.length-1,Math.floor(rand()*options.length))];
  const bend=0.95+rand()*0.1,loud=0.9+rand()*0.2;
  return pick.map(n=>({...n,f:[n.f[0]*bend,n.f[1]*bend],g:n.g*loud}));
}
export const soundOptions=(kind,mood)=>((sounds[mood]||sounds.calm)[kind]||[]).length;
export const soundWord={happy:'bright trilling chimes',calm:'a soft chime',sleepy:'a sleepy little snore',grumpy:'a sour, unimpressed hmph',stressed:'a nervous, trembling flutter'};
export const seaWord={happy:'a happy zip of clicks and a curling whistle',calm:'a soft, slow whistle',sleepy:'a sleepy, drifting whistle',grumpy:'a low, buzzing grumble of a call',stressed:'quick clicks and a restless whistle'};
export const creatureWord={happy:'happy chirrups and trills',calm:'a soft coo',sleepy:'a sleepy burble',grumpy:'a grumpy little grumble',stressed:'nervous chittering'};

// Draws the notes into samples. The House plays exactly this; the sample files are made the same way.
export function renderNotes(notes,{rate=44100,volume=0.8,seed=7}={}){
  const end=notes.reduce((m,n)=>Math.max(m,n.t+n.d),0)+0.05;
  const out=new Float32Array(Math.ceil(end*rate));
  let state=seed>>>0||1;
  const noise=()=>{state=(state*1664525+1013904223)>>>0;return state/2147483648-1;};
  const TAU=Math.PI*2;
  for(const n of notes){
    const len=Math.floor(n.d*rate),start=Math.floor(n.t*rate);
    const a=n.a??Math.min(0.012,n.d/4),r=n.r??n.d*0.6;
    let phase=0,x1=0,x2=0,y1=0,y2=0,b0=1,b1=0,b2=0,a1=0,a2=0,px1=0,px2=0,py1=0,py2=0,pb0=0,pa1=0,pa2=0;
    for(let i=0;i<len&&start+i<out.length;i++){
      const t=i/rate,k=t/n.d;
      let f=0;
      if(n.f[0]>0&&n.f[1]>0){
        // fp/pk: the pitch rises (or dips) to fp at point pk of the note, then glides on to the end.
        if(n.fp>0){const pk=n.pk??0.4;f=k<pk?n.f[0]*Math.pow(n.fp/n.f[0],k/pk):n.fp*Math.pow(n.f[1]/n.fp,(k-pk)/Math.max(0.001,1-pk));}
        else f=n.f[0]*Math.pow(n.f[1]/n.f[0],k);
      }
      if(n.vib)f+=n.vib[1]*Math.sin(TAU*n.vib[0]*t);
      phase+=f/rate;
      const p=phase-Math.floor(phase);
      let v;
      switch(n.w){
        case 'noise':v=noise();break;
        case 'triangle':v=p<0.5?4*p-1:3-4*p;break;
        case 'voice':{
          // A soft creature voice: the note and a few quiet harmonics, rounder than any square wave.
          const h=n.h||[1,0.35,0.15];v=0;
          for(let j=0;j<h.length;j++)if(h[j]&&f*(j+1)<rate*0.45)v+=h[j]*Math.sin(TAU*(j+1)*phase);
          break;
        }
        case 'square':case 'sawtooth':{
          // Built from harmonics, so low notes stay round instead of harsh.
          const top=Math.max(1,Math.min(24,Math.floor(9000/Math.max(40,f))));
          v=0;
          if(n.w==='sawtooth'){for(let h=1;h<=top;h++)v+=Math.sin(TAU*h*phase)/h;v*=0.55;}
          else{for(let h=1;h<=top;h+=2)v+=Math.sin(TAU*h*phase)/h;v*=0.9;}
          break;
        }
        default:v=Math.sin(TAU*phase);
      }
      if(n.lp){
        if(i%32===0){
          const c=Math.min(rate*0.45,n.lp[0]*Math.pow(n.lp[1]/n.lp[0],k)),w0=TAU*c/rate,alpha=Math.sin(w0)/(2*0.8),cw=Math.cos(w0),a0=1+alpha;
          b0=(1-cw)/2/a0;b1=(1-cw)/a0;b2=b0;a1=-2*cw/a0;a2=(1-alpha)/a0;
        }
        const y=b0*v+b1*x1+b2*x2-a1*y1-a2*y2;x2=x1;x1=v;y2=y1;y1=y;v=y;
      }
      if(n.bp){
        // A moving resonance, like a mouth or a wet throat opening and closing.
        if(i%32===0){
          const c=Math.min(rate*0.45,n.bp[0]*Math.pow(n.bp[1]/n.bp[0],k)*(n.wah?1+n.wah[1]*Math.sin(TAU*n.wah[0]*t):1)),w0=TAU*c/rate,alpha=Math.sin(w0)/(2*(n.bpq||2)),cw=Math.cos(w0),a0=1+alpha;
          pb0=alpha/a0;pa1=-2*cw/a0;pa2=(1-alpha)/a0;
        }
        const y=pb0*v-pb0*px2-pa1*py1-pa2*py2;px2=px1;px1=v;py2=py1;py1=y;
        const w=n.bpw??0.8;v=v*(1-w)+y*w*2.2;
      }
      let env=t<a?Math.sin(Math.PI/2*t/a)**2:n.decay?Math.exp(-(t-a)/n.decay):1;
      const left=n.d-t;if(left<r)env*=Math.sin(Math.PI/2*Math.max(0,left)/r)**2;
      if(n.trem)env*=1-n.trem[1]*(0.5+0.5*Math.sin(TAU*n.trem[0]*t));
      out[start+i]+=v*env*n.g;
    }
  }
  // A soft ceiling so stacked notes never crackle.
  for(let i=0;i<out.length;i++)out[i]=Math.tanh(out[i]*1.3)/Math.tanh(1.3)*volume;
  return out;
}

// Plays a sound on a shared AudioContext made on the first touch (browsers allow sound only after one).
// A sound that lasts as long as the touch does: a low hum while held, a purr while petted or scritched,
// a squeezed note while squished. It follows the finger (level 0 to 1) and fades out when the finger lets go.
// Everything stays low and warm, far under the 1400 Hz cap.
export const SUSTAIN={
  hold:{happy:220,calm:196,sleepy:165,grumpy:147,stressed:233},
  pet:{happy:131,calm:117,sleepy:98,grumpy:92,stressed:139},
  squish:{happy:262,calm:233,sleepy:196,grumpy:175,stressed:294}
};
export function sustainPlan(kind,mood){
  const k=kind==='scritch'?'pet':kind==='spread'?'squish':kind;
  const f=(SUSTAIN[k]||SUSTAIN.hold)[mood]||(SUSTAIN[k]||SUSTAIN.hold).calm;
  // purr: a low tone pulsed about 24 times a second; hum: a slow double beat like a heartbeat.
  if(k==='pet')return {f,partial:f*2,pulse:kind==='scritch'?18:24,depth:0.75,gain:0.16,vib:0};
  if(k==='squish')return {f,partial:f*1.5,pulse:6,depth:0.3,gain:0.14,vib:3};
  return {f,partial:f*2,pulse:1.15,depth:0.55,gain:0.13,vib:0.6};
}
export function createSustain({Audio=globalThis.AudioContext||globalThis.webkitAudioContext}={}){
  let ctx=null,nodes=null;
  function stop(fade=0.3){
    if(!nodes||!ctx)return;const n=nodes;nodes=null;const t=ctx.currentTime;
    try{n.out.gain.cancelScheduledValues(t);n.out.gain.setValueAtTime(n.out.gain.value,t);n.out.gain.linearRampToValueAtTime(0,t+fade);for(const o of n.osc)o.stop(t+fade+0.05);}catch{}
  }
  return {
    start(kind,mood){
      if(!Audio)return false;
      try{
        ctx=ctx||new Audio();if(ctx.state==='suspended')ctx.resume?.();
        stop(0.12);
        const p=sustainPlan(kind,mood),t=ctx.currentTime;
        const out=ctx.createGain();out.gain.setValueAtTime(0,t);out.gain.linearRampToValueAtTime(p.gain,t+0.25);out.connect(ctx.destination);
        const body=ctx.createGain();body.gain.value=1-p.depth/2;body.connect(out);
        const tone=ctx.createOscillator();tone.type='sine';tone.frequency.value=Math.min(1400,p.f);
        const over=ctx.createOscillator();over.type='triangle';over.frequency.value=Math.min(1400,p.partial);
        const overGain=ctx.createGain();overGain.gain.value=0.18;
        tone.connect(body);over.connect(overGain);overGain.connect(body);
        const lfo=ctx.createOscillator();lfo.frequency.value=p.pulse;const lfoGain=ctx.createGain();lfoGain.gain.value=p.depth/2;lfo.connect(lfoGain);lfoGain.connect(body.gain);
        const osc=[tone,over,lfo];
        if(p.vib){const v=ctx.createOscillator();v.frequency.value=p.vib;const vg=ctx.createGain();vg.gain.value=p.f*0.012;v.connect(vg);vg.connect(tone.frequency);osc.push(v);}
        for(const o of osc)o.start(t);
        nodes={out,tone,over,osc,plan:p};
        return true;
      }catch{nodes=null;return false;}
    },
    // How hard or fast the touch is right now: louder and a touch higher when quick, softer when still.
    level(x){
      if(!nodes||!ctx)return;const v=clamp(x,0,1),t=ctx.currentTime,p=nodes.plan;
      try{nodes.out.gain.setTargetAtTime(p.gain*(0.35+0.65*v),t,0.08);nodes.tone.frequency.setTargetAtTime(Math.min(1400,p.f*(1+0.06*v)),t,0.1);}catch{}
    },
    stop,
    get on(){return Boolean(nodes);}
  };
}
export function createVoice({Audio=globalThis.AudioContext||globalThis.webkitAudioContext}={}){
  let ctx=null;
  return {
    play(notes,volume=0.8){
      if(!Audio||!notes.length)return false;
      try{
        ctx=ctx||new Audio();
        if(ctx.state==='suspended')ctx.resume?.();
        const data=renderNotes(notes,{rate:ctx.sampleRate||44100,volume:clamp(volume,0,1),seed:Math.floor(Math.random()*1e9)});
        const buffer=ctx.createBuffer(1,data.length,ctx.sampleRate||44100);
        if(buffer.copyToChannel)buffer.copyToChannel(data,0);else buffer.getChannelData(0).set(data);
        const src=ctx.createBufferSource();src.buffer=buffer;src.connect(ctx.destination);src.start();
        return true;
      }catch{return false;}
    }
  };
}

// ---------- The shape of a touch ----------
// points: [{x,y,t}] in screen pixels and milliseconds, as the finger moved.
export function strokeShape(points){
  const p=(points||[]).filter((q,i,a)=>!i||Math.hypot(q.x-a[i-1].x,q.y-a[i-1].y)>=3);
  if(p.length<3)return 'short stroke';
  let length=0,turn=0,sx=0,sy=0,prev=null;
  for(let i=1;i<p.length;i++){
    const dx=p[i].x-p[i-1].x,dy=p[i].y-p[i-1].y;length+=Math.hypot(dx,dy);sx+=Math.abs(dx);sy+=Math.abs(dy);
    const a=Math.atan2(dy,dx);
    if(prev!==null){let d=a-prev;while(d>Math.PI)d-=2*Math.PI;while(d<-Math.PI)d+=2*Math.PI;turn+=d;}
    prev=a;
  }
  const chord=Math.hypot(p.at(-1).x-p[0].x,p.at(-1).y-p[0].y);
  if(Math.abs(turn)>=4.4&&chord<length*0.35)return 'circle';
  // Zigzag: the main direction keeps reversing, by at least a few pixels each time.
  const along=sx>=sy?'x':'y';let dir=0,run=0,flips=0;
  for(let i=1;i<p.length;i++){
    const d=p[i][along]-p[i-1][along];run+=d;
    if(Math.abs(run)>=10){const sign=Math.sign(run);if(dir&&sign!==dir)flips++;dir=sign;run=0;}
  }
  if(flips>=2)return 'zigzag stroke';
  if(flips===1)return 'back-and-forth stroke';
  if(chord>=length*0.75)return length>=120?'long stroke':'short stroke';
  return 'wandering stroke';
}
// How fast, in body-widths a second: slow and lingering, or quick and playful.
export function paceOf(points,width=300){
  const p=points||[];if(p.length<2)return '';
  let length=0;for(let i=1;i<p.length;i++)length+=Math.hypot(p[i].x-p[i-1].x,p[i].y-p[i-1].y);
  const secs=Math.max(0.05,(p.at(-1).t-p[0].t)/1000),speed=length/Math.max(80,width)/secs;
  return speed<0.6?'slow':speed>1.8?'quick':'';
}
// Where on the body, from the direction the renderer found under the finger.
export function whereOf(dir,roughness=0){
  if(!Array.isArray(dir))return '';
  const [x,y,z]=dir;
  if(z>=0.86)return 'your middle';
  if(roughness>0.55)return 'one of your spikes';
  const side=Math.abs(x)>=Math.abs(y)?(x<0?'left':'right'):(y<0?'bottom':'top');
  return 'your '+side+(side==='left'||side==='right'?' side':' edge');
}
const agoWords=(ms)=>{const m=Math.floor(ms/60000);return m<1?'just now':m===1?'a minute ago':m+' minutes ago';};
const times=n=>n===1?'once':n===2?'twice':(['three','four','five','six','seven','eight','nine'][n-3]||n)+' times';
// One touch in plain words, with how much of it is still lingering.
export function describeTouch(e,now=Date.now(),{name='your person',ago:showAgo=true}={}){
  const pace=e.pace==='slow'?'slow, gentle ':e.pace==='quick'?'quick, playful ':'';
  const where=e.where||'you';
  const secs=Math.max(1,Math.round((e.ms||0)/1000));
  let what;
  if(e.kind==='pet')what='a '+pace+(e.shape||'stroke')+(e.where?' across '+e.where:'');
  else if(e.kind==='poke')what=e.where?'a poke on '+e.where:'a poke';
  else if(e.kind==='hold')what=(secs>=10?name+' holding you for a long, steady while, a finger resting on ':name+' holding you, a finger resting on ')+where+' for '+secs+' s';
  else if(e.kind==='taps')what=(e.count||2)+' quick taps'+(e.where?' on '+e.where:'')+(e.count>=4?', like drumming fingers':'');
  else if(e.kind==='scritch')what='scritches'+(e.where?' on '+e.where:'')+', a finger rubbing small circles for '+secs+' s';
  else if(e.kind==='spread')what='two fingers spreading you open, stretching you'+(secs>=2?' for '+secs+' s':'');
  else what='a squish'+(e.where?' from '+e.where:'')+(secs>=2?', held '+secs+' s':'');
  if(!showAgo)return what;
  const ago=now-(e.at||now);
  return what+' ('+agoWords(ago)+(ago<60000?', still fading':'')+')';
}

// The note the resident gets with their person's next message: what kind of touch, how many, and what it heard.
export function describeTouches(events,{name='your person',now=Date.now()}={}){
  if(!events?.length)return '';
  const heard=new Set();
  for(const e of events){const w=e.sound!==undefined?e.sound:soundWord[e.mood];if(w)heard.add(w);}
  // The newest six in full; any older ones counted, so the note stays short.
  const recent=events.slice(-6),older=events.slice(0,-6),count={};
  for(const e of older)count[e.kind]=(count[e.kind]||0)+1;
  const earlier=Object.entries(count).map(([k,n])=>touchKinds[k]+' you '+times(n)).join(', ');
  return '[touch] '+name+' touched your amoeba: '+recent.map(e=>describeTouch(e,now,{name})).join('; ')+'.'+
    (earlier?' Before that, '+name+' '+earlier+'.':'')+
    (heard.size?' It answered with '+[...heard].join(' and ')+'.':'')+' If it changes how you feel, a feel tag shows it; you don’t have to.';
}
