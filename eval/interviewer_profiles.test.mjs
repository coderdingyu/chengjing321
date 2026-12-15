import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from '../frontend/node_modules/typescript/lib/typescript.js';
const code=ts.transpileModule(readFileSync(new URL('../frontend/src/coach/interviewerProfiles.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {withAvatar,recommendedVoices,selectedRounds}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
test('appearance changes recommend voices without changing personality or job role',()=>{
 const original={round:1,avatarId:'lin',style:'gentle',roleId:'lead',voices:recommendedVoices('lin')};
 const next=withAvatar(original,'shen');assert.equal(next.style,'gentle');assert.equal(next.roleId,'lead');assert.equal(next.voices.stepfun,'wenrounansheng');assert.equal(next.voices.openai,'cedar');assert.equal(original.avatarId,'lin');
});
test('an explicitly chosen nondefault voice survives a different appearance',()=>{
 const next=withAvatar({round:2,avatarId:'lin',style:'strict',roleId:'peer',voices:{stepfun:'wenrounansheng',openai:'ash'}},'lu');assert.equal(next.voices.stepfun,'wenrounansheng');assert.equal(next.voices.openai,'ash');assert.equal(next.style,'strict');
});
test('single-round selections keep actual round numbers',()=>{
 assert.deepEqual(selectedRounds('ALL'),[1,2,3]);assert.deepEqual(selectedRounds('SECOND'),[2]);assert.deepEqual(selectedRounds('THIRD'),[3]);
});
