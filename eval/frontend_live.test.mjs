import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from '../frontend/node_modules/typescript/lib/typescript.js';
const code = ts.transpileModule(readFileSync(new URL('../frontend/src/coach/liveTurnGate.ts', import.meta.url), 'utf8'), {compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const { LiveTurnGate, audiblePosition } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const pcm = (rate=24000) => new Uint8Array(rate/5).fill(33);
test('FR-LIVE-06 default blocks even loud speech throughout generation and queued playback', () => {
  const g = new LiveTurnGate(); g.begin();
  for(let i=0;i<30;i++){const r=g.frame(pcm(),.9,true,i*100);assert.equal(r.interrupt,false);assert(r.frames.every(f=>f.every(x=>x===0)));}
  g.done(); assert(g.frame(pcm(),.9,true,4000).frames[0].every(x=>x===0));
});
test('playback tail stays protected, then normal speech passes unchanged',()=>{
  const g=new LiveTurnGate();g.playbackEnded(1000);assert(g.frame(pcm(),.2,false,1200).frames[0].every(x=>x===0));
  const frame=pcm();assert.equal(g.frame(frame,.2,false,1350).frames[0],frame);
});
test('manual interruption immediately opens input, next response protects again',()=>{
  const g=new LiveTurnGate();g.begin();g.manual();const frame=pcm();assert.equal(g.frame(frame,.2,true,0).frames[0],frame);
  g.begin();assert(g.frame(frame,.2,true,100).frames[0].every(x=>x===0));
});
test('patient mode ignores a short mm, cough, and isolated peaks',()=>{
  const g=new LiveTurnGate('patient');g.begin();
  for(let i=0;i<40;i++) assert.equal(g.frame(pcm(),i%4===0?.9:.01,true,i*100).interrupt,false);
});
for(const rate of [16000,24000]) test(`sustained insertion at ${rate} retains the first syllable, cancels once`,()=>{
  const g=new LiveTurnGate('patient',rate);g.begin();const frames=Array.from({length:8},()=>pcm(rate));
  for(let i=0;i<7;i++)assert.equal(g.frame(frames[i],.12,true,i*100).interrupt,false);
  const r=g.frame(frames[7],.12,true,700);assert.equal(r.interrupt,true);assert.deepEqual(r.frames,frames);
  assert.equal(g.frame(pcm(rate),.12,true,800).interrupt,false);
});
test('switching to complete mode clears pre-roll without sending it',()=>{
  const g=new LiveTurnGate('patient');g.begin();for(let i=0;i<6;i++)g.frame(pcm(),.2,true,i*100);
  g.mode='complete';g.resetFrames();assert(g.frame(pcm(),.2,true,700).frames[0].every(x=>x===0));
});
test('truncate identifies currently audible item, excluding gaps and later queued items',()=>{
  const items=new Map([['a',{start:1,duration:2,segments:[{start:1,duration:1},{start:3,duration:1}]}],['b',{start:4,duration:2,segments:[{start:4,duration:2}]}]]);
  assert.deepEqual(audiblePosition(items,3.5),{itemId:'a',playedMs:1500});
  assert.deepEqual(audiblePosition(items,4.5),{itemId:'b',playedMs:500});
  assert.deepEqual(audiblePosition(items,0),{itemId:'a',playedMs:0});
  assert.deepEqual(audiblePosition(items,7),{itemId:'',playedMs:0});
});
test('push-to-talk mode gates audio until held and silences immediately on release',()=>{
  const g=new LiveTurnGate('ptt');
  const frame=pcm();
  assert(g.frame(frame,.5,false,0).frames[0].every(x=>x===0));
  g.setPtt(true);
  assert.equal(g.frame(frame,.5,false,100).frames[0],frame);
  g.setPtt(false);
  assert(g.frame(frame,.5,false,200).frames[0].every(x=>x===0));
});
