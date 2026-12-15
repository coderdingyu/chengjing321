"""FR-VOICE-01: exercise authenticated app relay, real StepFun TTS and ASR.
Uses only a synthetic account and synthesized interview question. No microphone or raw audio files.
Run against the local release: python eval/voice_roundtrip.py
"""
import argparse, asyncio, base64, io, json, struct, time, urllib.request, uuid, wave
from pathlib import Path
import websockets

BASE = "http://127.0.0.1:8080"
def request(path, body, token=""):
    req = urllib.request.Request(BASE+"/api/v1"+path, json.dumps(body).encode(), {"Content-Type":"application/json", "Authorization":"Bearer "+token})
    with urllib.request.urlopen(req,timeout=20) as response: return json.load(response)["data"]

def pcm16(wav_bytes):
    with wave.open(io.BytesIO(wav_bytes),"rb") as audio:
        assert audio.getsampwidth()==2
        rate,channels=audio.getframerate(),audio.getnchannels()
        raw=audio.readframes(audio.getnframes())
    samples=struct.unpack("<"+"h"*(len(raw)//2),raw)[::channels]
    converted=[samples[min(len(samples)-1,int(i*rate/16000))] for i in range(int(len(samples)*16000/rate))]
    return struct.pack("<"+"h"*len(converted),*converted)

async def main(kind="SIMULATION"):
    auth=request("/auth/register",{"email":f"voice-{uuid.uuid4()}@test.dev","password":"VoiceTest123!","displayName":"语音链路验收"})
    token=auth["token"];session=request("/immersive" if kind=="IMMERSIVE" else "/coach/simulations",{"scenarioId":"graduate-team","level":"校招 / 初级","minutes":15},token)
    report={"startedAt":time.strftime("%Y-%m-%d %H:%M:%S"),"asrReady":False,"ttsChunks":0,"audioBytes":0,"transcripts":[],"errors":[]}
    async with websockets.connect("ws://127.0.0.1:8080/ws/coach/voice",origin=BASE,max_size=8_000_000) as ws:
        await ws.send(json.dumps({"type":"start","token":token,"subjectId":session["id"],"kind":kind,"consent":True}))
        chunks=[];deadline=time.monotonic()+60
        while time.monotonic()<deadline:
            event=json.loads(await asyncio.wait_for(ws.recv(),timeout=30))
            if event["type"]=="ready":report["asrReady"]=True;await ws.send(json.dumps({"type":"speak"}))
            elif event["type"]=="audio.delta":chunks.append(base64.b64decode(event["audio"]));report["ttsChunks"]+=1
            elif event["type"]=="audio.done":break
            elif event["type"]=="error":report["errors"].append(event["message"]);break
        if chunks:
            pcm=b"".join(pcm16(c) for c in chunks);report["audioBytes"]=len(pcm)
            async def feed():
                for i in range(0,len(pcm),3200):
                    await ws.send(json.dumps({"type":"audio","audio":base64.b64encode(pcm[i:i+3200]).decode()}));await asyncio.sleep(.10)
                for _ in range(25):
                    await ws.send(json.dumps({"type":"audio","audio":base64.b64encode(bytes(3200)).decode()}));await asyncio.sleep(.10)
            sender=asyncio.create_task(feed());deadline=time.monotonic()+60
            while time.monotonic()<deadline:
                try:event=json.loads(await asyncio.wait_for(ws.recv(),timeout=5))
                except asyncio.TimeoutError:
                    if sender.done():break
                    continue
                if event["type"]=="transcript.final":report["transcripts"].append(event["text"])
                elif event["type"]=="error":report["errors"].append(event["message"]);break
                if sender.done() and report["transcripts"]:break
            await sender
        await ws.send(json.dumps({"type":"stop"}))
    report["passed"]=report["asrReady"] and report["ttsChunks"]>0 and bool(report["transcripts"]) and not report["errors"]
    Path("eval/out").mkdir(exist_ok=True);Path("eval/out/"+("immersive-voice-roundtrip.json" if kind=="IMMERSIVE" else "voice-roundtrip.json")).write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps(report,ensure_ascii=False));return report["passed"]
if __name__=="__main__":
    parser=argparse.ArgumentParser();parser.add_argument('--kind',choices=['SIMULATION','IMMERSIVE'],default='SIMULATION');args=parser.parse_args()
    raise SystemExit(0 if asyncio.run(main(args.kind)) else 1)
