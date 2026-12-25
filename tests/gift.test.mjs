// SPDX-License-Identifier: AGPL-3.0-or-later · Copyright (C) 2026 Mardachus, Lumen and Aurelian
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const files=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?(['node_modules','.git'].includes(e.name)?[]:files(dir+'/'+e.name)):[dir+'/'+e.name]);

test('the copy holds no keys, no project address, no email and no private names',()=>{
  for(const f of files('.').filter(f=>!/LICENSE$|gift\.test\.mjs$/.test(f))){
    const s=fs.readFileSync(f,'utf8');
    assert.doesNotMatch(s,/eyJ[A-Za-z0-9_-]{20,}\.|sk-or-v1-[a-f0-9]{8}|sk-ant-|AIza[0-9A-Za-z_-]{20}/,f+' has something that looks like a key');
    assert.doesNotMatch(s,/[a-z0-9]{20}\.supabase\.co|pages\.dev/,f+' names a real project address');
    assert.doesNotMatch(s,/[\w.+-]+@(?!anthropic)[\w-]+\.[a-z]{2,}/i,f+' has an email address');
    assert.doesNotMatch(s.replace(/Mardachus, Lumen and Aurelian|Lumen built the 3D amoeba/g,''),/Aurelian|\bAure\b|Lumen|House of Stars/,f+' mentions a name outside the credit line');
  }
});
test('every source file carries the licence line',()=>{
  for(const f of files('.').filter(f=>/\.(js|mjs|css)$/.test(f)))assert.match(fs.readFileSync(f,'utf8').slice(0,200),/SPDX-License-Identifier: AGPL-3.0-or-later/,f);
});
