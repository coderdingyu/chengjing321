/** Real StepAudio + actual frontend gate. Synthetic inputs only, no microphone or audio files. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import ts from '../frontend/node_modules/typescript/lib/typescript.js';
const code=ts.transpileModule(readFileSync(new URL('../frontend/src/coach/liveTurnGate.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {LiveTurnGate}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const report={microphoneUsed:false,audioStored:false,protectedFrames:0,accidentalInputEvents:0,openingAudioChunks:0,openingAudioSeconds:0,openingText:'',candidate:'',reply:'',manualInterruption:false,errors:[]};
let token='', room, ws, timer;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function api(path,body){const r=await fetch('http://127.0.0.1:8080/api/v1'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw new Error('API '+r.status);return d.data;}
function connect(){ws=new WebSocket('ws://127.0.0.1:8080/ws/coach/live');return new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=()=>reject(new Error('local websocket unavailable'));});}
function send(e){if(ws.readyState===1)ws.send(JSON.stringify(e));}
async function close(){clearInterval(timer);if(ws?.readyState===1){send({type:'stop'});await Promise.race([new Promise(resolve=>ws.addEventListener('close',resolve,{once:true})),sleep(3000)]);ws.close();}}
try{
  if(!process.env.INTERVIEW_TEST_STEP_KEY)throw new Error('Set the local test key environment variable');
  // stdout is captured in memory and is never logged or written to disk.
  const pcm=Buffer.from(execFileSync(process.env.INTERVIEW_TEST_PYTHON || 'python',['-c',"import sys,asyncio,base64;sys.path.insert(0,'eval');from live_voice_roundtrip import synthetic;print(base64.b64encode(asyncio.run(synthetic('请问这道题有哪些约束条件？'))).decode())"],{maxBuffer:8_000_000,timeout:60000}).toString().trim(),'base64');
  const a=await api('/auth/register',{email:'voice-turn-'+crypto.randomUUID()+'@test.dev',password:'LiveTest123!',displayName:'语音轮次合成验收'});token=a.token;
  room=await api('/immersive',{scenarioId:'backend-incident',level:'中级',minutes:15,focus:'合成音频轮次保护验收'});report.roomId=room.id;
  await connect();const gate=new LiveTurnGate();gate.begin();let ready=false,done=false,playUntil=0,opening=true,failed;
  ws.onmessage=({data})=>{const e=JSON.parse(data);if(e.type==='error')failed=new Error(e.message);
    if(e.type==='ready')ready=true;
    if(e.type==='response.started'){gate.begin();done=false;}
    if(e.type==='response.done'){done=true;gate.done();}
    if(e.type==='audio.delta'){const duration=Buffer.from(e.audio,'base64').length/48;playUntil=Math.max(performance.now()+25,playUntil)+duration;if(opening){report.openingAudioChunks++;report.openingAudioSeconds+=duration/1000;}}
    if(opening&&['speech.started','candidate.final'].includes(e.type))report.accidentalInputEvents++;
    if(e.type==='interviewer.final'){if(opening)report.openingText=e.text;else report.reply=e.text;}
    if(e.type==='candidate.final'&&!opening)report.candidate=e.text;
  };
  send({type:'start',token,subjectId:room.id,consent:true,voice:'linjiajiejie',expectedProvider:'stepfun',expectedModel:'stepaudio-3-realtime-preview'});
  const start=performance.now();
  timer=setInterval(()=>{if(!ready)return;const now=performance.now(),playing=now<playUntil;const loud=gate.blocked(playing,now);const frame=new Uint8Array(4800);if(loud)frame.fill(77);const r=gate.frame(frame,loud?.9:0,playing,now);if(loud){report.protectedFrames++;assert(r.frames.every(f=>f.every(x=>x===0)));}assert.equal(r.interrupt,false);for(const f of r.frames)send({type:'audio',audio:Buffer.from(f).toString('base64')});},100);
  while(!(done&&report.openingText&&performance.now()>playUntil+400)){if(failed)throw failed;if(performance.now()-start>65000)throw new Error('opening timeout');await sleep(100);}
  clearInterval(timer);assert(report.openingAudioChunks>2);assert(report.protectedFrames>3);assert.equal(report.accidentalInputEvents,0);opening=false;done=false;
  for(let i=0;i<pcm.length;i+=4800){send({type:'audio',audio:pcm.subarray(i,i+4800).toString('base64')});await sleep(100);}
  timer=setInterval(()=>send({type:'audio',audio:Buffer.alloc(4800).toString('base64')}),100);
  const inputEnded=performance.now();while(!(done&&report.candidate&&report.reply)){if(failed)throw failed;if(performance.now()-inputEnded>40000)throw new Error('answer timeout');await sleep(100);}
  report.replyCompletedSeconds=+( (performance.now()-inputEnded)/1000 ).toFixed(2);await close();
  await connect();let interrupted=false;failed=null;
  ws.onmessage=({data})=>{const e=JSON.parse(data);if(e.type==='error')failed=new Error(e.message);if(e.type==='audio.delta'&&!interrupted){send({type:'interrupt',itemId:e.itemId,playedMs:0});interrupted=true;}if(e.type==='response.done'&&interrupted)report.manualInterruption=true;};
  send({type:'start',token,subjectId:room.id,consent:true,voice:'linjiajiejie'});
  const reconnect=performance.now();while(!report.manualInterruption){if(failed)throw failed;if(performance.now()-reconnect>30000)throw new Error('manual interruption timeout');await sleep(100);}
  await close();await api('/immersive/'+room.id+'/end',{});const saved=await api('/immersive/'+room.id);report.leaseReleased=!saved.liveActive;report.candidateSaved=saved.turns.some(t=>t.role==='candidate'&&t.text===report.candidate);report.passed=report.leaseReleased&&report.candidateSaved&&report.manualInterruption;
}catch(e){report.errors.push(e.message);report.passed=false;}finally{await close();if(room){try{await api('/immersive/'+room.id+'/end',{});}catch{}}}
report.openingAudioSeconds=+report.openingAudioSeconds.toFixed(2);writeFileSync('eval/out/live-turn-roundtrip.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));process.exitCode=report.passed?0:1;
