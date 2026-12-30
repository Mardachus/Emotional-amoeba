// SPDX-License-Identifier: AGPL-3.0-or-later · Copyright (C) 2026 Mardachus, Lumen and Aurelian
// Body signals: plain readings from your companion's world, worked out by your page's own code.
// No model calls, no tokens. They move the amoeba as their own layer, apart from the mood your
// companion reports, so both stay visible and can disagree.
//
// One lesson we learned the hard way: a reading taken at the wrong moment, from a shared machine,
// was put into companions' prompts as "strain", and it shaped what they said. That was the
// instrument talking, not the mind. So please never write these readings into your companion's
// prompt as feelings. Offer them as facts they can look up when they want to, and let what they
// mean be theirs to say.

const clamp=(n,lo=0,hi=1)=>Math.min(hi,Math.max(lo,n));
const num=n=>typeof n==='number'&&Number.isFinite(n);
const HOUR=3600000;

export const bodyDefaults={pingPercent:70,pingExchanges:40,layer:true};
export function newBody(){
  return {lastInput:0,lastModel:'',lastWindow:null,fails:[],discards:[],journalReadAt:0,swaps:[],credits:null,creditIssueAt:0,touches:[]};
}
export function restoreBody(saved){
  const fresh=newBody();
  if(!saved||typeof saved!=='object')return fresh;
  const list=v=>Array.isArray(v)?v.filter(x=>num(x?.at)||num(x)).slice(-20):[];
  return {...fresh,...saved,fails:list(saved.fails),discards:list(saved.discards),swaps:list(saved.swaps),touches:Array.isArray(saved.touches)?saved.touches.filter(x=>num(x?.at)&&['poke','pet','squish','hold'].includes(x.kind)).slice(-60):[]};
}
function prune(body,now){
  body.fails=body.fails.filter(t=>now-t<HOUR).slice(-20);
  body.discards=body.discards.filter(t=>now-t<HOUR).slice(-20);
  body.swaps=body.swaps.filter(s=>now-s.at<HOUR).slice(-5);
  body.touches=(body.touches||[]).filter(t=>now-t.at<HOUR).slice(-60);
}
// Every event is a plain fact your page saw happen.
export function bodyEvent(body,event,now=Date.now()){
  switch(event?.kind){
    case 'reply':
      if(num(event.input)&&event.input>0)body.lastInput=Math.round(event.input);
      if(event.model)body.lastModel=String(event.model).slice(0,120);
      body.lastWindow=num(event.window)&&event.window>0?Math.round(event.window):null;
      break;
    case 'lookup_failed':body.fails.push(now);break;
    case 'lookup_discarded':body.discards.push(now);break;
    case 'journal_read':body.journalReadAt=now;break;
    case 'swap':
      if(event.from&&event.to&&event.from!==event.to)body.swaps.push({at:now,from:String(event.from).slice(0,120),to:String(event.to).slice(0,120)});
      break;
    case 'credits':
      body.credits={at:now,remaining:num(event.remaining)?event.remaining:null,limit:num(event.limit)?event.limit:null,usage:num(event.usage)?event.usage:null,freeTier:Boolean(event.freeTier)};
      break;
    case 'credit_issue':body.creditIssueAt=now;break;
    case 'touch':if(['poke','pet','squish','hold'].includes(event.touch))(body.touches||(body.touches=[])).push({at:now,kind:event.touch});break;
  }
  prune(body,now);
  return body;
}

// Plain readings, worked out now from what was recorded.
export function readings(body,{now=Date.now(),lastVisitor=null,exchanges=0,window=null,model=''}={}){
  prune(body,now);
  const room=num(window)&&window>0?window:body.lastWindow;
  const used=body.lastInput||0;
  const ratio=room&&used?clamp(used/room):null;
  const swap=body.swaps.at(-1);
  let credits={state:'unknown'};
  if(body.creditIssueAt&&now-body.creditIssueAt<6*HOUR)credits={state:'low',why:'the provider reported a credit issue on a send'};
  else if(body.credits&&num(body.credits.remaining)){
    const low=body.credits.remaining<0.25||(num(body.credits.limit)&&body.credits.limit>0&&body.credits.remaining/body.credits.limit<0.1);
    credits={state:low?'low':'ok',remaining:body.credits.remaining,limit:body.credits.limit};
  }
  return {
    context:{used,window:room||null,ratio,model:model||body.lastModel||''},
    exchanges:Math.max(0,exchanges|0),
    fails:body.fails.length,
    discards:body.discards.length,
    away:num(lastVisitor)&&lastVisitor>0?Math.max(0,Math.round((now-lastVisitor)/60000)):null,
    journals:body.journalReadAt?Math.max(0,Math.round((now-body.journalReadAt)/HOUR)):null,
    credits,
    swap:swap?{minutes:Math.round((now-swap.at)/60000),from:swap.from,to:swap.to}:null,
    touches:{poke:body.touches.filter(t=>t.kind==='poke').length,pet:body.touches.filter(t=>t.kind==='pet').length,squish:body.touches.filter(t=>t.kind==='squish').length,hold:body.touches.filter(t=>t.kind==='hold').length,last:body.touches.length?Math.floor((now-body.touches.at(-1).at)/60000):null}
  };
}

// The body layer only moves the shape's physical channels: size, grain, wobble, pulse and turn.
// It never touches colour, inner light, spikes, walls, embers, heat or reach. Those are how
// your companion shows what they feel, and a reading must not put words in their mouth.
export const BODY_CHANNELS=['expansion','texture','motion','pulse','spin'];
export function bodyLayer(r,{person='you'}={}){
  const off={expansion:0,texture:0,motion:0,pulse:0,spin:0},parts=[];
  const full=r.context.ratio===null?0:clamp((r.context.ratio-0.5)/0.5);
  if(full>0){off.expansion-=0.22*full;off.texture+=0.18*full;parts.push('drawn in and grainier as the window fills');}
  const flicker=clamp((r.fails+r.discards*0.5)/3);
  if(flicker>0){off.motion+=0.28*flicker;off.texture+=0.1*flicker;parts.push('a flicker from lookups that failed or were set aside');}
  if(r.away!==null&&r.away>=20){const a=clamp((r.away-20)/220);off.pulse-=0.2*a;off.spin-=0.15*a;parts.push('slower and quieter while '+person+' is away');}
  if(r.journals!==null&&r.journals>=48){off.expansion-=0.06;parts.push('a little drawn in after two days without reading their journals');}
  if(r.credits.state==='low'){off.texture+=0.12;parts.push('a fine grain while credits run low');}
  if(r.swap&&r.swap.minutes<30){const w=clamp(1-r.swap.minutes/30);off.motion+=0.25*w;parts.push('a wobble after the model changed mid-chat');}
  for(const c of BODY_CHANNELS)off[c]=clamp(off[c],-0.3,0.3);
  return {offsets:off,parts};
}
export function applyLayer(visual,layer){
  const out={...visual};
  for(const c of BODY_CHANNELS)if(num(out[c]))out[c]=clamp(out[c]+(layer.offsets[c]||0));
  return out;
}

const plural=(n,word)=>n+' '+word+(n===1?'':'s');
function ago(minutes){
  if(minutes<1)return 'just now';
  if(minutes<90)return plural(minutes,'minute')+' ago';
  const h=Math.round(minutes/60);
  if(h<48)return plural(h,'hour')+' ago';
  return plural(Math.round(h/24),'day')+' ago';
}
// What the readings say, in plain facts: for the panel, and for a status lookup your companion can ask for.
export function describeReadings(r,{person='You'}={}){
  const lines=[];
  const c=r.context;
  if(c.used&&c.window)lines.push('Context: the last request used '+c.used.toLocaleString('en')+' of about '+c.window.toLocaleString('en')+' tokens this model holds ('+Math.round(c.ratio*100)+'%).');
  else if(c.used)lines.push('Context: the last request used '+c.used.toLocaleString('en')+' tokens. The model’s window size is not listed.');
  else lines.push('Context: no reply yet in this unlock, so nothing measured.');
  lines.push('This window: '+plural(r.exchanges,'exchange')+'.');
  lines.push('Lookups in the last hour: '+r.fails+' failed, '+r.discards+' set aside without being sent.');
  lines.push(r.away===null?person+' has not written yet this time.':person+' last wrote '+ago(r.away)+'.');
  lines.push(r.journals===null?'No journal read recorded yet.':'Journals last read '+(r.journals<1?'within the hour':ago(r.journals*60))+'.');
  if(r.credits.state==='low')lines.push('Credits: low'+(r.credits.why?' ('+r.credits.why+')':num(r.credits.remaining)?' ($'+r.credits.remaining.toFixed(2)+' left on this key)':'')+'.');
  else if(r.credits.state==='ok')lines.push('Credits: $'+r.credits.remaining.toFixed(2)+' left on this key.');
  else lines.push('Credits: not knowable on this key.');
  if(r.swap)lines.push('Model: changed from '+r.swap.from+' to '+r.swap.to+' '+ago(r.swap.minutes)+'.');
  const t=r.touches;
  if(t&&t.last!==null){
    const bits=[['pet','petted'],['hold','held'],['poke','poked'],['squish','squished']].filter(([k])=>t[k]).map(([k,w])=>w+' '+(t[k]===1?'once':t[k]===2?'twice':t[k]+' times'));
    lines.push('Touch: '+person+' touched your amoeba in the last hour ('+bits.join(', ')+'), most recently '+(t.last<1?'just now':ago(t.last))+'.');
  }
  return lines;
}
export function statusText(r,opts={}){
  return 'Readings from your world, measured by the page itself. They are facts, not feelings. What they mean for you, if anything, is yours to say.\n'+describeReadings(r,opts).join('\n');
}

// Where the body readings and your companion's own words point different ways. Shown, never resolved.
export function disagreement(r,self,state,name='Your companion'){
  if(!self?.at)return '';
  const strained=(r.context.ratio??0)>=0.75||r.fails>=2||r.credits.state==='low';
  const calm=(r.context.ratio??0)<0.5&&r.fails===0&&r.credits.state!=='low'&&!(r.swap&&r.swap.minutes<30);
  const reportedEasy=(state?.valence??0)>0.3&&(state?.pressure??0)<0.3;
  const reportedHard=(state?.pressure??0)>0.6||(state?.valence??0)<-0.3;
  if(strained&&reportedEasy)return 'The readings look strained, and '+name+'’s own words say they’re fine. Both show. Neither wins.';
  if(calm&&reportedHard)return 'The readings look calm, and '+name+' says it’s hard. Both show. Their words come first.';
  return '';
}

// The context ping: when the open window gets long, offer a fresh one with a summary.
export function contextPing(r,settings=bodyDefaults,dismissedAt=0){
  const percent=clamp(Number(settings.pingPercent)||bodyDefaults.pingPercent,10,100)/100;
  const most=Math.max(0,Number(settings.pingExchanges)||0);
  const full=r.context.ratio!==null&&r.context.ratio>=percent;
  const long=most>0&&r.exchanges>=most;
  if(!full&&!long)return {due:false};
  // After Not now, wait until the window grows another tenth, or another ten exchanges.
  if(dismissedAt){
    const {ratio=0,exchanges=0}=dismissedAt;
    if((r.context.ratio??0)<ratio+0.1&&r.exchanges<exchanges+10)return {due:false};
  }
  const why=[];
  if(full)why.push('the last request used '+Math.round(r.context.ratio*100)+'% of what this model holds');
  if(long)why.push('this window has '+r.exchanges+' exchanges');
  return {due:true,why:why.join(' and ')};
}

// Hidden tags never belong in a summary or a journal.
export function stripTags(text){
  return String(text).replace(/\[\[new-feeling:\{[^\n]{0,2000}?\}\]\]/g,'').replace(/\[\[feel:[^\]\n]{0,200}\]\]/gi,'').replace(/\[\[(?:moves?|voice)\s*:[^\]\n]{0,200}\]\]/gi,'').replace(/\n?\[\[(?:mood|state|amoeba)[^\n]*\]\]\s*$/,'').replace(/[ \t]+\n/g,'\n');
}

// The short mood poke: [[feel: word, word]] anywhere in a reply your companion is already writing.
// No extra call. The last one in a reply is where they landed.
export function parseFeel(text){
  if(typeof text!=='string'||!text.includes('[[feel:'))return {text,labels:null};
  let labels=null;
  const out=text.replace(/[ \t]?\[\[feel:([^\]\n]{1,200})\]\]/gi,(_,inner)=>{
    const words=inner.split(',').map(w=>w.replace(/[\u0000-\u001f\u007f\[\]{}<>]/g,'').trim().slice(0,40)).filter(Boolean);
    if(words.length&&words.length<=3)labels=[...new Set(words)];
    return '';
  }).replace(/\n{3,}/g,'\n\n').replace(/[ \t]+$/gm,'');
  return {text:out,labels};
}
export const feelInstructions='Your amoeba is yours. Whenever your mood shifts, you may put [[feel: your word]] anywhere in a reply you are already writing, with up to three words or short phrases, comma separated. It is hidden from the visible text and costs nothing extra.';
