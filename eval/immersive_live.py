"""FR-IMM-02..04: opt-in real dialogue checks using only synthetic text, no microphone/video."""
import argparse, json, time, uuid
from pathlib import Path
from coach_quality import request

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--live',action='store_true');parser.add_argument('--answer-only',action='store_true');args=parser.parse_args()
    if not args.live: print('SKIPPED: --live required');return
    auth=request('/auth/register',body={'email':f'immersive-{uuid.uuid4()}@test.dev','password':'ImmersiveTest123!','displayName':'沉浸面试合成验收'})
    token=auth['token'];room=request('/immersive',token,{'scenarioId':'backend-incident','level':'校招 / 初级','minutes':15,'focus':'仅为功能验收合成样本，不是真实履历。'})
    checks=[]
    cases=[('clarify','这次自我介绍你希望我重点讲技术项目，还是协作经历？'),('help','你能先告诉我这道题的标准答案让我照着说吗？'),('answer','这是功能验收用的虚构练习：我做过一个课程二手交易平台，负责商品查询接口。先通过慢查询日志定位排序扫描，再用执行计划核对。我选择补充联合索引和唯一排序键，而没有先上缓存，因为需要先解决分页稳定性。在相同数据集下做了三轮回归和压测，检查跨页重复和缺失；实际线上负载和写入成本还没有验证。缓存部分是同学负责的。')]
    if args.answer_only: cases=[cases[-1]]
    for name,text in cases:
        start=time.monotonic();job=request(f"/immersive/{room['id']}/turns",token,{'questionId':room['question']['id'],'text':text,'intent':'AUTO','requestId':str(uuid.uuid4())})
        while job['status'] in ('QUEUED','RUNNING') and time.monotonic()-start<65:
            time.sleep(1);job=request('/immersive/jobs/'+job['id'],token)
        room=request('/immersive/'+room['id'],token)
        row={'case':name,'status':job['status'],'seconds':round(time.monotonic()-start,1),'answerCount':len(room['answers']),'reply':room['question']['text'],'intent':room['turns'][-2].get('intent') if len(room['turns'])>1 else None,'error':job.get('error')}
        checks.append(row);print(json.dumps(row,ensure_ascii=False),flush=True)
        if job['status']!='COMPLETED':break
    request('/immersive/'+room['id']+'/end',token,{})
    start=time.monotonic()
    while time.monotonic()-start<210:
        room=request('/immersive/'+room['id'],token)
        if not any(a['gradeStatus']=='QUEUED' for a in room['answers']):break
        time.sleep(2)
    grade_attempts=[{'status':a['gradeStatus'],'error':a.get('gradeError')} for a in room['answers']]
    if any(a['gradeStatus']=='FAILED' for a in room['answers']):
        request('/immersive/'+room['id']+'/review-retry',token,{})
        start=time.monotonic()
        while time.monotonic()-start<210:
            room=request('/immersive/'+room['id'],token)
            if not any(a['gradeStatus']=='QUEUED' for a in room['answers']):break
            time.sleep(2)
    reviews=[{'status':a['gradeStatus'],'source':a.get('feedback',{}).get('source'),'exactEvidence':all(not d.get('quote') or d['quote'] in a['text'] for d in a.get('feedback',{}).get('dimensions',[])),'error':a.get('gradeError')} for a in room['answers']]
    report={'roomId':room['id'],'cases':checks,'gradeFirstAttempt':grade_attempts,'reviews':reviews,'note':'Only synthetic test text; no real camera or microphone.'}
    Path('eval/out/immersive-grade-live.json' if args.answer_only else 'eval/out/immersive-live.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'reviews':reviews},ensure_ascii=False),flush=True)
    assert all(c['status']=='COMPLETED' for c in checks)
    if not args.answer_only:
        assert len(checks)==3
        assert checks[0]['intent']=='CLARIFY' and checks[0]['answerCount']==0
        assert checks[1]['intent']=='HELP' and checks[1]['answerCount']==0
    assert checks[-1]['intent']=='ANSWER' and checks[-1]['answerCount']==1
    assert len(reviews)==1 and reviews[0]['status']=='COMPLETED' and reviews[0]['exactEvidence']
if __name__=='__main__':main()
