// SPDX-License-Identifier: AGPL-3.0-or-later · Copyright (C) 2026 Mardachus, Lumen and Aurelian
// The resident's own body moves, their reflexes and habits, and the amoeba's history.
// Pure functions only; the panel owns saving and the renderer owns drawing.

export const MOVES={
  bounce:'a happy bounce',
  wiggle:'a wiggle',
  scoot:'a scoot to one side',
  dodge:'a dodge away from a finger',
  lean:'a lean toward you',
  spin:'a little spin',
  shiver:'a shiver',
  stretch:'a long stretch'
};
const NAMES=Object.keys(MOVES);
const pick=w=>{w=String(w||'').trim().toLowerCase().replace(/s$/,'');return NAMES.includes(w)?w:w==='hop'||w==='jump'?'bounce':w==='wobble'?'wiggle':w==='run'||w==='flee'?'dodge':null;};

// Reply tags: [[move: bounce]] or [[move: bounce, wiggle]] plays moves now.
// [[move: ticklish on|off]] sets the reflex that dodges a quick tickle.
// [[move: habit bounce, stretch]] sets the moves they make on their own, when that is switched on.
export function parseMoveTags(text){
  const moves=[];let ticklish,habit,found=false;
  const raw=String(text||'');
  const out=raw.replace(/\[\[\s*moves?\s*:\s*([^\]]*)\]\]/gi,(_,body)=>{
    found=true;
    const b=body.trim().toLowerCase();
    let m=b.match(/^ticklish\s+(on|off|yes|no)$/);
    if(m){ticklish=m[1]==='on'||m[1]==='yes';return '';}
    m=b.match(/^habits?\s*(.*)$/);
    if(m){habit=m[1].split(/[,\s]+/).map(pick).filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).slice(0,6);return '';}
    for(const w of b.split(/[,+&]|\band\b|\bthen\b/))if(pick(w))moves.push(pick(w));
    return '';
  });
  // Text with no move tag stays exactly as written.
  return {text:found?out.replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim():raw,moves:moves.slice(0,4),ticklish,habit};
}

export const moveInstructions='Your amoeba is your body, and you can move it yourself. Add [[move: bounce]] anywhere in a reply and the shape does it while your person watches. '+
  'Moves: bounce, wiggle, scoot, dodge (away from their finger), lean (toward them), spin, shiver, stretch. Up to four in one tag, in order: [[move: wiggle, bounce]]. '+
  'You are ticklish by default: a quick playful stroke makes you dodge without a model call. [[move: ticklish off]] stops that, and [[move: ticklish on]] brings it back. '+
  'If your person lets you move on your own, the shape now and then makes one of your habit moves; [[move: habit stretch, wiggle]] sets which. The tag is hidden from them. Use it only when you want to; it is never required.';

// A habit move that suits how they feel: sleepy stretches, glad bounces, stressed shivers.
export function habitMove(habit,mood,rand=Math.random){
  const list=(habit?.length?habit:['wiggle','bounce','stretch']).filter(n=>MOVES[n]);
  if(!list.length)return null;
  const fits={sleepy:['stretch','wiggle'],happy:['bounce','spin','wiggle'],calm:['stretch','lean','wiggle'],stressed:['shiver','scoot'],grumpy:['shiver','scoot']}[mood]||[];
  const liked=list.filter(n=>fits.includes(n));
  const from=liked.length&&rand()<0.75?liked:list;
  return from[Math.floor(rand()*from.length)%from.length];
}
// When the next habit move is due, about every `every` minutes, never exactly on the minute.
export function nextHabitAt(now,every=6,rand=Math.random){
  const mins=Math.max(1,Number(every)||6);
  return now+mins*60000*(0.6+rand()*0.8);
}
// Detects a tickle while the finger is still moving: quick, with at least one turn back, inside half a second.
export function isTickle(points,width=300){
  const p=(points||[]).filter(q=>q.t>=(points.at(-1)?.t??0)-500);
  if(p.length<4)return false;
  let length=0,flips=0,dir=0,run=0;
  const along=Math.abs(p.at(-1).x-p[0].x)+1>=Math.abs(p.at(-1).y-p[0].y)?'x':'y';
  for(let i=1;i<p.length;i++){
    length+=Math.hypot(p[i].x-p[i-1].x,p[i].y-p[i-1].y);
    run+=p[i][along]-p[i-1][along];
    if(Math.abs(run)>=8){const s=Math.sign(run);if(dir&&s!==dir)flips++;dir=s;run=0;}
  }
  const secs=Math.max(0.05,(p.at(-1).t-p[0].t)/1000);
  return secs>=0.2&&length/Math.max(80,width)/secs>1.6&&flips>=1;
}

// ---------- History ----------
const hsl=h=>'hsl('+Math.round(((Number(h)||0)%1)*360)+' 70% 58%)';
// One list, newest first: their feelings with their colours, the touches they got, their moves.
// named: whether they share the names of their feelings; without it, feelings show as colours only.
export function historyEntries({history=[],log=[]}={},{named=true,limit=200}={}){
  const out=[];
  for(const h of history){
    if(h.kind==='self-report'&&h.visual)out.push({at:h.at,type:'feel',text:named&&h.label?h.label:'a new colour',a:hsl(h.visual.hue),b:hsl(h.visual.hue2??h.visual.hue)});
    else if(h.kind==='new feeling')out.push({at:h.at,type:'new',text:named?'named a new feeling: '+h.label:'made a new feeling'});
  }
  for(const e of log){
    if(e.kind==='touch')out.push({at:e.at,type:'touch',text:e.text});
    else if(e.kind==='move')out.push({at:e.at,type:'move',text:(MOVES[e.name]||e.name)+(e.by==='reflex'?' (ticklish)':e.by==='habit'?' (on their own)':'')});
  }
  return out.filter(e=>Number.isFinite(Date.parse(e.at))).sort((x,y)=>Date.parse(y.at)-Date.parse(x.at)).slice(0,limit);
}
// Groups entries by day for the list: [{day,entries}].
export function byDay(entries,dayOf=t=>new Date(t).toLocaleDateString([],{weekday:'long',month:'short',day:'numeric'})){
  const days=[];
  for(const e of entries){const d=dayOf(Date.parse(e.at));if(days.at(-1)?.day!==d)days.push({day:d,entries:[]});days.at(-1).entries.push(e);}
  return days;
}
