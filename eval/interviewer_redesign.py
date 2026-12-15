"""Opt-in real-model acceptance for per-round interviewers; synthetic resume only.

python eval/interviewer_redesign.py --live
Uses the already configured local service. Never reads or prints provider credentials.
"""
import argparse,base64,json,time,uuid
from pathlib import Path
from coach_quality import request
from round_interview import upload, RESUME, ANSWER, PASSWORD

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--live',action='store_true');parser.add_argument('--resume',action='store_true');args=parser.parse_args()
    if not args.live:print('SKIPPED: --live required');return
    saved=json.loads(Path('eval/out/interviewer-redesign-session.json').read_text(encoding='utf-8')) if args.resume else None
    email=saved['email'] if saved else 'avatar-qa-'+uuid.uuid4().hex[:10]+'@test.dev'
    auth=request('/auth/login' if saved else '/auth/register',body={'email':email,'password':PASSWORD,'displayName':'人物与三轮合成验收'});token=auth['token']
    catalog=request('/immersive/catalog',token);voice=request('/immersive/live/status',token)
    assert len(catalog['avatars'])==3 and len(catalog['styles'])==3
    assert voice['configured'] and voice['provider']=='stepfun' and len(voice['voices'])==3
    configs=catalog['roundDefaults']
    if saved:room=request('/immersive/'+saved['roomId'],token)
    else:
        resume=upload(token);request('/resumes/'+resume['id']+'/confirm',token,{'text':RESUME})
        room=request('/immersive',token,{'scenarioId':'backend-incident','level':'校招 / 初级','minutes':30,'roundMode':'ALL','roundConfigs':configs,'resumeId':resume['id'],'jd':'后端开发岗位，关注数据库、接口实现、方案验证和团队协作。'})
    rid=room['id'];Path('eval/out').mkdir(parents=True,exist_ok=True)
    meta={'email':email,'roomId':rid,'url':'http://127.0.0.1:8080/immersive/'+rid}
    Path('eval/out/interviewer-redesign-session.json').write_text(json.dumps(meta,ensure_ascii=False),encoding='utf-8')
    print(json.dumps({'created':meta,'roundConfigs':room['roundConfigs']},ensure_ascii=False),flush=True)
    samples=[]
    for c in configs:
        sample=request('/immersive/live/preview',token,{'voice':c['voices']['stepfun'],'avatarId':c['avatarId'],'style':c['style']})
        pcm=base64.b64decode(sample['audio']);assert len(pcm)>2400 and len(pcm)%2==0 and sample['voice']==c['voices']['stepfun']
        samples.append({'voice':sample['voice'],'audioBytes':len(pcm),'sampleRate':sample['sampleRate']})
        print(json.dumps({'preview':samples[-1]},ensure_ascii=False),flush=True)
    def turn(text,intent):
        current=request('/immersive/'+rid,token)
        job=request('/immersive/'+rid+'/turns',token,{'questionId':current['question']['id'],'text':text,'intent':intent,'requestId':str(uuid.uuid4())})
        until=time.monotonic()+110
        while job['status'] in ('QUEUED','RUNNING') and time.monotonic()<until:
            time.sleep(1);job=request('/immersive/jobs/'+job['id'],token)
        assert job['status']=='COMPLETED',job.get('error')
        return request('/immersive/'+rid,token)
    if not saved:
        room=turn('我想确认一下，这道题更关注我自己的职责还是整个项目的结果？','CLARIFY')
        assert len(room['answers'])==0
    summaries=[{'round':a['round'],'question':a['question'],'profile':a['interviewerProfile']} for a in room['answers']]
    for number in (1,2,3):
        if any(a.get('round')==number for a in room['answers']):continue
        while room['stage']['round']<number:room=request('/immersive/'+rid+'/next',token,{})
        before=room['question']['text'];profile=room['interviewerProfile']
        room=turn(ANSWER if number<3 else '我希望从后端开发岗位开始，先把数据库、接口设计与测试验证做扎实。课程项目中我发现自己需要加强真实负载下的性能验证。我会每个月复盘一次能力差距，向团队请教，并逐步承担更复杂的交付。','ANSWER')
        assert any(a.get('round')==number for a in room['answers'])
        summaries.append({'round':number,'question':before,'profile':profile})
        print(json.dumps({'answeredRound':number,'style':profile['style'],'avatar':profile['avatarId']},ensure_ascii=False),flush=True)
        if number==1:
            room=request('/immersive/'+rid+'/pause',token,{})
            updated={**configs[0],'style':'gentle'}
            room=request('/immersive/'+rid+'/rounds/1/interviewer',token,updated,'PUT')
            assert room['interviewerProfile']['style']=='gentle'
            assert next(a for a in room['answers'] if a.get('round')==1)['interviewerProfile']['style']=='rigorous'
            room=request('/immersive/'+rid+'/resume',token,{})
    assert len({s['question'] for s in summaries})==3
    room=request('/immersive/'+rid+'/end',token,{})
    until=time.monotonic()+200
    while any(a['gradeStatus']=='QUEUED' for a in room['answers']) and time.monotonic()<until:
        time.sleep(2);room=request('/immersive/'+rid,token)
    assert all(a['gradeStatus']=='COMPLETED' for a in room['answers']),[(a['gradeStatus'],a.get('gradeError')) for a in room['answers']]
    assert len(room['report']['dimensions'])==6 and len(room['report']['rounds'])==3
    result={**meta,'result':'PASS','previews':samples,'rounds':summaries,'clarificationNotGraded':True,'historicalConfigPreserved':True,'sixDimensions':True,'note':'Synthetic text and provider audio outputs only. Human microphone conversation remains a manual acceptance check.'}
    Path('eval/out/interviewer-redesign.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8');print('PASS: three rounds, historical profiles, previews and six-dimensional report',flush=True)

if __name__=='__main__':main()
