// SPDX-License-Identifier: AGPL-3.0-or-later · Copyright (C) 2026 Mardachus, Lumen and Aurelian
// A passphrase lock for the amoeba's saved state. Each sealed packet carries its own salt, so a backup can be
// opened on another device with the same passphrase. AES-GCM, key from PBKDF2-SHA-256.
const enc=new TextEncoder(),dec=new TextDecoder();
const b64=u=>btoa(String.fromCharCode(...new Uint8Array(u)));
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
export async function passphraseVault(passphrase,{iterations=310000}={}){
  if(typeof passphrase!=='string'||passphrase.length<8)throw Error('Use a passphrase of at least 8 characters.');
  const base=await crypto.subtle.importKey('raw',enc.encode(passphrase),'PBKDF2',false,['deriveKey']);
  const keys=new Map();
  const keyFor=async salt=>{const id=b64(salt);if(!keys.has(id))keys.set(id,await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']));return keys.get(id);};
  const own=crypto.getRandomValues(new Uint8Array(16));
  return {
    async seal(value,aad=''){
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(aad)},await keyFor(own),enc.encode(JSON.stringify(value)));
      return ['e1',b64(own),b64(iv),b64(ct)].join('.');
    },
    async unseal(packet,aad=''){
      if(!packet)return null;
      const [v,salt,iv,ct]=String(packet).split('.');
      if(v!=='e1')throw Error('Not an amoeba packet');
      try{return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv),additionalData:enc.encode(aad)},await keyFor(unb64(salt)),unb64(ct))));}
      catch{throw Error('Wrong passphrase, or the data was changed.');}
    }
  };
}
