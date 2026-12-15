"""FR-LIVE-05: real native duplex smoke test with synthesized speech; no microphone/audio files."""
import asyncio, base64, json, os, time, uuid
from pathlib import Path
import websockets
from coach_quality import request as api_request

def request(method, path, body=None, token=""):
    return api_request(path, token, body, method)

async def synthetic(text):
    pcm=bytearray()
    async with websockets.connect('wss://api.stepfun.com/v1/realtime?model=stepaudio-3-realtime-preview',additional_headers={'Authorization':'Bearer '+os.environ['INTERVIEW_TEST_STEP_KEY']},max_size=8_000_000) as ws:
        while True:
            e=json.loads(await asyncio.wait_for(ws.recv(),30))
            if e['type']=='session.created':await ws.send(json.dumps({'type':'session.update','session':{'modalities':['text','audio'],'instructions':'你是朗读器，只朗读用户给出的中文，不回应问题、不加解释。','voice':'wenrounansheng','input_audio_format':'pcm16','output_audio_format':'pcm16'}}))
            if e['type']=='session.updated':
                await ws.send(json.dumps({'type':'conversation.item.create','item':{'type':'message','role':'user','content':[{'type':'input_text','text':text}]}}));await ws.send(json.dumps({'type':'response.create'}))
            if e['type']=='response.audio.delta':pcm.extend(base64.b64decode(e['delta']))
            if e['type']=='error':raise RuntimeError('Synthetic audio provider failed')
            if e['type']=='response.done':break
    return pcm

async def main():
    email='native-live-'+str(uuid.uuid4())+'@test.dev'
    auth=request('POST','/auth/register',{'email':email,'password':'LiveTest123!','displayName':'Live 合成语音验收'})
    token=auth['token'];room=request('POST','/immersive',{'scenarioId':'backend-incident','level':'中级','minutes':15,'focus':'合成音频验收，不是真实求职者数据'},token)
    report={'testEmail':email,'roomId':room['id'],'model':request('GET','/immersive/live/status',None,token)['model'],'microphoneUsed':False,'audioStored':False,'turns':[],'errors':[]}
    phrases=['您希望我介绍工作项目还是个人项目？','我负责一个订单服务的数据库迁移。我先对比迁移前后的订单数量和金额，使用百分之一的流量灰度发布，监控错误率和延迟。发现错误率升高后，我回滚路由并保留旧库，随后排查到时区转换问题，修复后再次核对数据。']
    Path('eval/out/live-voice-running.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    clips=[]
    for text in phrases: clips.append(await synthetic(text))
    try:
        async with websockets.connect('ws://127.0.0.1:8080/ws/coach/live',origin='http://127.0.0.1:8080',max_size=8_000_000) as ws:
            await ws.send(json.dumps({'type':'start','subjectId':room['id'],'token':token,'consent':True,'voice':'linjiajiejie'}))
            start=time.monotonic();opening=0
            while True:
                e=json.loads(await asyncio.wait_for(ws.recv(),30))
                if e['type']=='error':raise RuntimeError(e['message'])
                if e['type']=='audio.delta':opening+=1
                if e['type']=='ready':report['readySeconds']=round(time.monotonic()-start,3)
                if e['type']=='response.done':break
            report['openingAudioChunks']=opening
            for pcm in clips:
                row={'candidate':'','interviewer':'','audioChunks':0,'replySecondsAfterInput':None};last_audio=[0.0]
                async def feed():
                    for i in range(0,len(pcm),4800):
                        await ws.send(json.dumps({'type':'audio','audio':base64.b64encode(pcm[i:i+4800]).decode()}));await asyncio.sleep(.10)
                    last_audio[0]=time.monotonic()
                    for _ in range(24):await ws.send(json.dumps({'type':'audio','audio':base64.b64encode(bytes(4800)).decode()}));await asyncio.sleep(.10)
                sender=asyncio.create_task(feed());deadline=time.monotonic()+max(45,len(pcm)/48000+30)
                while time.monotonic()<deadline:
                    e=json.loads(await asyncio.wait_for(ws.recv(),30))
                    if e['type']=='error':raise RuntimeError(e['message'])
                    if e['type']=='candidate.final':row['candidate']=e['text']
                    if e['type']=='interviewer.final':row['interviewer']=e['text']
                    if e['type']=='audio.delta':
                        row['audioChunks']+=1
                        if row['replySecondsAfterInput'] is None and last_audio[0]:row['replySecondsAfterInput']=round(time.monotonic()-last_audio[0],3)
                    if e['type']=='response.done' and row['candidate'] and row['audioChunks']:break
                await sender;report['turns'].append(row)
            await ws.send(json.dumps({'type':'stop'}));await ws.wait_closed()
        # Reconnect the same room, interrupt a provider reply, then close cleanly.
        async with websockets.connect('ws://127.0.0.1:8080/ws/coach/live',origin='http://127.0.0.1:8080',max_size=8_000_000) as ws:
            await ws.send(json.dumps({'type':'start','subjectId':room['id'],'token':token,'consent':True,'voice':'wenrounansheng'}))
            while True:
                e=json.loads(await asyncio.wait_for(ws.recv(),30))
                if e['type']=='error':raise RuntimeError(e['message'])
                if e['type']=='audio.delta':await ws.send(json.dumps({'type':'interrupt','itemId':e['itemId'],'playedMs':0}));report['reconnectedAndInterrupted']=True;break
            await asyncio.sleep(.5);await ws.send(json.dumps({'type':'stop'}));await ws.wait_closed()
        request('POST','/immersive/'+room['id']+'/end',{},token)
        retried=False;deadline=time.monotonic()+240
        while time.monotonic()<deadline:
            saved=request('GET','/immersive/'+room['id'],None,token)
            pending=any(t.get('classification')=='QUEUED' for t in saved['turns']) or any(a['gradeStatus']=='QUEUED' for a in saved['answers'])
            failed=any(t.get('classification')=='FAILED' for t in saved['turns']) or any(a['gradeStatus']=='FAILED' for a in saved['answers'])
            if failed and not pending and not retried:request('POST','/immersive/'+room['id']+'/review-retry',{},token);retried=True
            elif not pending:break
            await asyncio.sleep(4)
        report['savedCandidates']=[{'text':t['text'],'intent':t.get('intent'),'classification':t.get('classification'),'error':t.get('classificationError')} for t in saved['turns'] if t['role']=='candidate']
        report['grades']=[{'status':a['gradeStatus'],'error':a.get('gradeError'),'source':a['feedback'].get('source'),'exactEvidence':all(not d.get('quote') or d['quote'] in a['text'] for d in a['feedback'].get('dimensions',[]))} for a in saved['answers']]
        report['leaseReleased']=not saved.get('liveActive')
        report['passed']=bool(report.get('reconnectedAndInterrupted')) and len(report['turns'])==2 and all(r['candidate'] and r['interviewer'] and r['audioChunks'] for r in report['turns']) and report['savedCandidates'][0]['intent']=='CLARIFY' and any(g['status']=='COMPLETED' and g['source']=='MODEL' and g['exactEvidence'] for g in report['grades'])
    except Exception as ex:report['errors'].append(str(ex) if isinstance(ex,RuntimeError) else type(ex).__name__);report['passed']=False
    Path('eval/out/live-voice-roundtrip.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(report,ensure_ascii=False));return report['passed']
if __name__=='__main__':raise SystemExit(0 if asyncio.run(main()) else 1)
