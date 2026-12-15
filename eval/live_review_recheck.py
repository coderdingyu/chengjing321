"""Retry the saved synthetic Live run after grading changes; preserve its original report."""
import json,time
from pathlib import Path
from coach_quality import request

report=json.loads(Path('eval/out/live-voice-roundtrip.json').read_text(encoding='utf-8'))
auth=request('/auth/login',body={'email':report['testEmail'],'password':'LiveTest123!'})
token=auth['token'];path='/immersive/'+report['roomId'];start=time.monotonic()
request(path+'/review-retry',token,{},'POST')
while time.monotonic()-start<230:
    saved=request(path,token)
    if not any(t.get('classification')=='QUEUED' for t in saved['turns']) and not any(a['gradeStatus']=='QUEUED' for a in saved['answers']):break
    time.sleep(3)
report['gradingRecheckSeconds']=round(time.monotonic()-start,2)
report['grades']=[{'status':a['gradeStatus'],'error':a.get('gradeError'),'source':a['feedback'].get('source'),'calibration':a['feedback'].get('calibration',{}).get('method'),'exactEvidence':bool(a['feedback'].get('dimensions')) and all(not d.get('quote') or d['quote'] in a['text'] for d in a['feedback'].get('dimensions',[]))} for a in saved['answers']]
report['savedCandidates']=[{k:t.get(k) for k in ['text','intent','classification','classificationError']} for t in saved['turns'] if t['role']=='candidate']
report['passed']=bool(report.get('reconnectedAndInterrupted')) and report['openingAudioChunks']>0 and len(report['turns'])==2 and all(r['candidate'] and r['interviewer'] and r['audioChunks'] for r in report['turns']) and report['savedCandidates'][0]['intent']=='CLARIFY' and len(report['grades'])==1 and all(g['status']=='COMPLETED' and g['source']=='MODEL' and g['exactEvidence'] and g['calibration']=='AI_SECOND_PASS' for g in report['grades'])
report['recheckNote']='Same saved synthetic speech; compact two-pass review enabled, original failed run retained.'
Path('eval/out/live-voice-roundtrip-final.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps(report,ensure_ascii=False))
raise SystemExit(0 if report['passed'] else 1)
