"""Explicit live smoke test using synthetic text only; never log credentials/audio."""
import asyncio, json, os, time, sys
from pathlib import Path
import websockets

async def main():
    report = {"model": "stepaudio-3-realtime-preview", "events": {}, "texts": [], "firstAudioSeconds": None}
    start = time.monotonic()
    try:
        async with websockets.connect("wss://api.stepfun.com/v1/realtime?model=" + report["model"], additional_headers={"Authorization": "Bearer " + os.environ["INTERVIEW_TEST_STEP_KEY"]}, max_size=8_000_000, open_timeout=20) as ws:
            while time.monotonic()-start < 50:
                e = json.loads(await asyncio.wait_for(ws.recv(), 25))
                kind = e.get("type", "")
                report["events"][kind] = report["events"].get(kind, 0)+1
                if kind == "session.created":
                    await ws.send(json.dumps({"type":"session.update","session":{"modalities":["text","audio"],"instructions":"你是中文模拟面试官。请用一句简短的话询问候选人的项目经历。","voice":"linjiajiejie","input_audio_format":"pcm16","output_audio_format":"pcm16","turn_detection":{"type":"server_vad","silence_duration_ms":1000,"prefix_padding_ms":500}}}))
                if kind == "session.updated":
                    await ws.send(json.dumps({"type":"conversation.item.create","item":{"type":"message","role":"user","content":[{"type":"input_text","text":"你好，我们开始面试吧。"}]}}))
                    start = time.monotonic()
                    await ws.send(json.dumps({"type":"response.create"}))
                if kind == "response.audio.delta" and report["firstAudioSeconds"] is None:
                    report["firstAudioSeconds"] = round(time.monotonic()-start, 3)
                    if '--interrupt' in sys.argv:
                        await ws.send(json.dumps({"type":"response.cancel","event_id":"cancel-probe"}))
                        await ws.send(json.dumps({"type":"conversation.item.truncate","event_id":"truncate-probe","item_id":e['item_id'],"content_index":0,"audio_end_ms":0}))
                if kind in ["response.audio_transcript.done", "response.text.done"]: report["texts"].append(e.get("transcript", e.get("text", "")))
                if kind == "error":
                    report["errorCode"] = e.get("error",{}).get("code", "provider_error")
                    report["errorType"] = e.get("error",{}).get("type", ""); report["errorMessage"] = str(e.get("error",{}).get("message", ""))[:400]; report["errorEvent"] = e.get("error",{}).get("event_id", "")
                    break
                if kind == "conversation.item.truncated": report["interruptionVerified"] = True; break
                if kind == "response.done" and "--interrupt" not in sys.argv: break
    except Exception as ex: report["errorType"] = type(ex).__name__
    report["passed"] = report["firstAudioSeconds"] is not None and "errorType" not in report
    Path("eval/out").mkdir(exist_ok=True)
    Path("eval/out/step-realtime-probe.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps(report,ensure_ascii=False))
asyncio.run(main())
