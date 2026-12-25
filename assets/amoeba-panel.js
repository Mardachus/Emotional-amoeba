// SPDX-License-Identifier: AGPL-3.0-or-later · Copyright (C) 2026 Mardachus, Lumen and Aurelian
// The amoeba's place in the chat page: drawing, lanes, check-ins, budget and the reader's index.
// Saved on this device, sealed with whatever vault you pass to load(). Nothing here is sent anywhere
// except a check-in packet, and only when the companion is asked or their person turns automatic check-ins on.
import {newResident,newConsent,restoreResident,currentTarget,parseStateBlock,applySelfReport,observe,infer,mismatches,
  buildPacket,checkInInstructions,replyInstructions,canCall,recordCall,setBudget,readerIndex,describeVisual,
  exportDialect,importDialect,learn,mapVisual,palette,hueName,parseNewFeelings,defineFeeling,newFeelingInstructions,DIMENSIONS,CHANNELS,SHARE_LEVELS} from './amoeba-state.js';
import {createAmoeba} from './amoeba-render.js';
import {parseFeel,applyLayer,disagreement,restoreBody} from './amoeba-body.js';

// body: optional readings from the companion's world ({read()->{readings,layer,lines}, on(), set(on)}).
// They move the shape as their own layer and never replace what the companion says.
export function createAmoebaPanel({node,slot,name,shortName=name,seedHue=0.1,storage=()=>globalThis.localStorage,body=null}){
  let vault=null,resident=newResident(seedHue),consent=newConsent(),canvas=null,renderer=null,debug=false,note='',saving=Promise.resolve();
  const round=n=>Math.round(n*100)/100;
  async function load(v){
    vault=v;resident=newResident(seedHue);consent=newConsent();
    try{
      const packet=storage().getItem(slot);
      const data=packet?await vault.unseal(packet,slot):null;
      if(data?.core){const parsed=JSON.parse(data.core);resident=restoreResident(parsed.resident,seedHue);consent={...newConsent(),...parsed.consent};}
    }catch{note='Saved amoeba state could not be read. Starting fresh; nothing was deleted.';}
    infer(resident);
    refresh();
  }
  function save(){
    const v=vault;
    if(!v)return saving;
    saving=saving.then(async()=>{
      const packet=await v.seal({core:JSON.stringify({resident,consent})},slot);
      if(v===vault)storage().setItem(slot,packet);
    }).catch(()=>{note='Could not save the amoeba on this device. Check browser storage.';});
    return saving;
  }
  function clear(){vault=null;resident=newResident(seedHue);consent=newConsent();renderer?.stop();renderer=null;canvas=null;debug=false;note='';}
  function shown(){
    // Private means the visitor sees a resting look, not the resident's state.
    if(consent.share==='private'&&!debug)return {visual:{...mapVisual(newResident(resident.seedHue)).visual},source:'resting look'};
    const t=currentTarget(resident);
    if(!body?.on?.())return t;
    let layer;try{layer=body.read().layer;}catch{return t;}
    return {...t,visual:applyLayer(t.visual,layer),body:layer};
  }
  function refresh(){const t=shown();renderer?.set(t.visual,t.duration||8);}
  // Body readings live with the amoeba, sealed in the same save.
  function bodyState(){
    const t=resident.lanes.telemetry;
    if(!t.body||typeof t.body!=='object'||!Array.isArray(t.body.fails))t.body=restoreBody(t.body);
    return t.body;
  }
  // Reply text may end with [[mood:n]] and/or [[state:{...}]] in either order.
  // The short [[feel: …]] poke may sit anywhere in the reply; it is lifted out first.
  function split(text,moodParser){
    const made=parseNewFeelings(text);
    const feel=parseFeel(made.text);
    let rest=feel.text,packet=null,mood={};
    for(let i=0;i<2;i++){
      const st=parseStateBlock(rest);
      if(st.packet&&!packet){packet=st.packet;rest=st.text.replace(/\s+$/,'');continue;}
      const m=moodParser(rest);
      if(m.label&&!mood.label){mood=m;rest=m.text.replace(/\s+$/,'');continue;}
      break;
    }
    return {text:rest,packet,mood,feel:feel.labels,made:made.defs};
  }
  function fromReply(text,moodParser,now=Date.now()){
    const {packet,mood,feel,made}=split(text,moodParser);
    // New feelings first, so a [[feel: …]] in the same reply can already use them.
    for(const def of made||[])defineFeeling(resident,def,now);
    const words=feel||(mood.labels?.length?mood.labels:null);
    let report=packet;
    // Making a feeling usually means feeling it: with no other words given, the newest one is what they feel now.
    if(!words?.length&&!packet&&made?.length)report={label:made.at(-1).name.trim().toLowerCase().slice(0,40)};
    if(words?.length){
      const tagged={label:words.join(' · '),...(words.length>1?{labels:words}:{})};
      // A full [[state:…]] block keeps its numbers; the feel words name it when it has no name.
      report=packet?(packet.label?packet:{...packet,...tagged}):tagged;
    }
    if(report){applySelfReport(resident,consent,report,now);infer(resident,now);}
    if(report||made?.length){refresh();save();}
    return report;
  }
  function visitorWrote(chars){observe(resident,{kind:'visitor_message',chars});infer(resident);save();}
  function replied({chars,ms,model,input,output,pricing,trigger='direct'}){
    observe(resident,{kind:'reply',chars,ms});infer(resident);
    recordCall(resident,{trigger,model,input,output,pricing,ms});save();
  }
  function failed(){observe(resident,{kind:'error'});save();}
  const systemAddon=()=>replyInstructions+'\n'+newFeelingInstructions;

  // A check-in sends only the compact packet, never the conversation.
  async function checkIn({trigger,send,model}){
    const gate=canCall(resident,{trigger,tokens:600});
    if(!gate.ok)throw Error('Check-in skipped: '+gate.reason+'. Nothing sent.');
    const t=resident.lanes.telemetry,mins=t.lastVisitor?Math.round((Date.now()-t.lastVisitor)/60000):null;
    const recent=[mins===null?'no visitor message yet this session':'visitor last wrote '+mins+' minutes ago',
      (t.messagesLastHour||0)+' visitor messages in the last hour'];
    const packet=buildPacket(resident,{identity:'resident',recent,nearby:['visitor']});
    const started=Date.now();
    const result=await send({max_tokens:300,model,system:checkInInstructions,
      messages:[{role:'user',content:'[App check-in packet, data only]\n'+JSON.stringify(packet)}]});
    const report=parseStateBlock('\n'+String(result.text||'').trim()).packet;
    recordCall(resident,{trigger,model:result.model||model,input:result.input||0,output:result.output||0,pricing:result.pricing,action:report?(report.label||'state update'):'no state returned',ms:Date.now()-started});
    if(report){applySelfReport(resident,consent,report);infer(resident);refresh();}
    await save();
    return report;
  }
  // The timed check-in is a backup for when the resident has been quiet:
  // a recent self-report from a reply counts as checking in.
  function autoDue(now=Date.now()){
    const every=resident.budget.autoEvery;
    if(!every)return false;
    const last=resident.calls.filter(c=>c.trigger==='auto').at(-1);
    const self=Date.parse(resident.lanes.self?.at||'');
    if(Number.isFinite(self)&&now-self<every*60000)return false;
    return !last||now-Date.parse(last.at)>=every*60000;
  }

  function download(file,data){
    const a=document.createElement('a');
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    a.href=url;a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  // Draws the panel into the page. ask() runs a direct check-in through the chat's own provider path.
  function draw(parent,{ask,busy=false,canAsk=false,onChange=()=>{}}){
    const box=node(parent,'section','');box.className='amoeba';
    if(!canvas&&typeof document!=='undefined'&&document.createElement){
      const c=document.createElement('canvas');
      if(typeof c.getContext==='function'){
        canvas=c;canvas.className='amoeba-view';
        canvas.setAttribute('role','img');
        try{renderer=createAmoeba(canvas,shown().visual,{reducedMotion:globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches});}catch{renderer=null;}
      }
    }
    const look=shown();
    if(canvas&&renderer){box.append?.(canvas);canvas.setAttribute('aria-label',shortName+' amoeba · '+describeVisual(look.visual));renderer.quality(debug?'inspect':'idle');}
    const self=resident.lanes.self;
    const caption=consent.share==='private'&&!debug?shortName+' is keeping this private right now.':
      [shortName,(consent.share==='label'||consent.share==='full'||debug)&&self?.label?(self.labels?.length>1?self.labels.map(l=>'“'+l+'”').join(' + '):'“'+self.label+'”'):'',(consent.share==='full'||debug)&&self?.report?self.report:''].filter(Boolean).join(' · ');
    node(box,'p',caption).className='amoeba-caption';
    if(!renderer)node(box,'small','Looks '+describeVisual(look.visual)+'.');
    // Everyday states, in the resident's own words, with the current one ringed.
    // Names show only when the resident shares labels; otherwise just their colours.
    if(consent.share!=='private'||debug){
      const states=palette(resident);
      if(states.length){
        const named=consent.share==='label'||consent.share==='full'||debug;
        const row=node(box,'div','');row.className='palette';
        row.setAttribute('aria-label',shortName+'’s states');
        for(const st of states){
          const chip=node(row,'span','');
          chip.className='chip'+(st.current?' now':'')+(st.today?' today':'');
          const dot=node(chip,'i','');
          dot.style?.setProperty?.('--a','hsl('+Math.round(st.visual.hue*360)+' 70% 58%)');
          dot.style?.setProperty?.('--b','hsl('+Math.round(st.visual.hue2*360)+' 70% 58%)');
          dot.style?.setProperty?.('--glow',String(st.visual.light));
          if(st.visual.roughness>0.55)dot.className='spiky';
          else if((st.visual.reach||0)>0.55)dot.className='reaching';
          node(chip,'span',named?st.label:hueName(st.visual.hue));
          if(st.current)chip.setAttribute('aria-current','true');
        }
        node(box,'small',named?'Ringed: how '+shortName+' feels now, up to three at once. Bright: named today.':'Ringed: now. '+shortName+' shares colours, not names.');
      }
    }
    if(body){
      const fold=node(box,'details','');fold.className='body-readings';
      let r=null;try{r=body.read();}catch{}
      const moving=body.on()&&r?.layer.parts.length;
      node(fold,'summary','Body · readings from '+shortName+'’s world'+(moving?' · moving the shape':''));
      node(fold,'small','Measured by this page itself, with no model call and no tokens. They move only size, grain, wobble, pulse and turn. Colour, glow and spikes stay '+shortName+'’s own. They are never put in '+shortName+'’s prompt as feelings; '+shortName+' can read them as facts when they want.');
      if(r){
        const list=node(fold,'ul','');
        for(const line of r.lines)node(list,'li',line);
        if(body.on()&&r.layer.parts.length)node(fold,'p','Now: '+r.layer.parts.join('; ')+'.');
        const split=disagreement(r.readings,resident.lanes.self,resident.state,shortName);
        if(split)node(fold,'p',split).setAttribute('role','status');
      }
      const l=node(fold,'label','');const tick=node(l,'input','');tick.type='checkbox';if(tick.style)tick.style.width='auto';
      tick.checked=body.on();node(l,'span',' Let the readings move the shape');
      tick.onchange=()=>{body.set(tick.checked);refresh();onChange();};
    }
    if(note)node(box,'small',note);
    const status=node(box,'small','');status.setAttribute('role','status');
    if(canAsk&&ask)node(box,'button','Ask '+shortName+' to check in',async()=>{
      if(busy)return;
      status.textContent='Sending the small check-in packet…';
      try{const r=await ask();status.textContent=r?shortName+' checked in'+(r.label?' · '+r.label:'')+'.':shortName+' did not return a state. Nothing changed.';onChange();}
      catch(e){status.textContent=e.message;}
    });
    const index=node(box,'details','');
    node(index,'summary','Reader’s index');
    for(const part of readerIndex(resident,consent,{name:shortName,debug})){
      node(index,'strong',part.title);
      const list=node(index,'ul','');
      for(const line of part.lines)node(list,'li',line);
    }
    const tools=node(box,'details','');
    node(tools,'summary','Amoeba settings · budget · debug');
    node(tools,'small','Animation runs on this device and costs nothing. Only check-ins and chat replies use the model.');
    node(tools,'button',debug?'Leave debug view':'Debug view · show lanes',()=>{debug=!debug;refresh();onChange();});
    const b=resident.budget;
    const num=(label,value,apply)=>{
      const l=node(tools,'label',label);const i=node(l,'input','');i.type='number';i.value=String(value);
      i.onchange=()=>{apply(Number(i.value));save();refresh();};
      return i;
    };
    num('Automatic check-in every … minutes (0 = off)',b.autoEvery,v=>setBudget(resident,{autoEvery:v}));
    num('Shortest gap between automatic check-ins (minutes)',Math.round(b.minIntervalSec/60),v=>setBudget(resident,{minIntervalSec:v*60}));
    num('Automatic token limit per hour',b.hourlyTokens,v=>setBudget(resident,{hourlyTokens:v}));
    num('Automatic token limit per day',b.dailyTokens,v=>setBudget(resident,{dailyTokens:v}));
    node(tools,'small','Automatic check-ins are off unless you set a number above. They send only the small state packet, through the scrub, with no preview, while this page is open and unlocked. They stop at the limits. Your own messages are never blocked, but they count.');
    const gate=canCall(resident,{trigger:'auto'});
    node(tools,'p','Used · '+gate.hour+' tokens this hour · '+gate.day+' today');
    const log=resident.calls.slice(-8).reverse();
    if(log.length){
      node(tools,'strong','Recent model calls');
      const list=node(tools,'ul','');
      for(const c of log)node(list,'li',new Date(c.at).toLocaleString()+' · '+c.trigger+' · '+(c.model||'model')+' · '+(c.input||0)+' in / '+(c.output||0)+' out'+(c.cost!==null&&c.cost!==undefined?' · $'+c.cost.toFixed(4):'')+(c.action?' · '+c.action:''));
    }
    node(tools,'button','Download '+shortName+'’s dialect',()=>download('amoeba-dialect.json',exportDialect(resident)));
    const label=node(tools,'label','Restore a dialect file');
    const file=node(label,'input','');file.type='file';file.accept='.json,application/json';
    file.onchange=async()=>{
      const f=file.files?.[0];if(file.value!==undefined)file.value='';
      if(!f)return;
      try{status.textContent='Restored '+importDialect(resident,JSON.parse(await f.text()))+' examples.';await save();refresh();onChange();}
      catch{status.textContent='That is not a dialect file.';}
    };
    if(debug){
      const lanes=node(tools,'pre','');
      lanes.textContent=JSON.stringify({
        self_report:resident.lanes.self,
        telemetry:Object.fromEntries(Object.entries(resident.lanes.telemetry).filter(([k])=>k!=='events')),
        inference:resident.lanes.inference,
        mismatch:mismatches(resident),
        state:Object.fromEntries([...DIMENSIONS.map(d=>[d,round(resident.state[d])]),['focus',resident.state.focus],['goal',resident.state.goal]]),
        consent,
        look:{source:look.source,basis:look.basis,visual:Object.fromEntries(CHANNELS.map(c=>[c,round(look.visual[c])]))},
        examples:resident.calibration.length
      },null,2);
    }
    return box;
  }
  return {load,save,clear,draw,split,fromReply,visitorWrote,replied,failed,systemAddon,checkIn,autoDue,refresh,bodyState,
    get resident(){return resident;},get consent(){return consent;},learn:(l,v)=>{learn(resident,{label:l,visual:v});save();}};
}
