"""FR-MODEL-01..04: real provider profile acceptance. Key arrives only via a temporary process environment."""
import json, os, uuid
from pathlib import Path
from coach_quality import request

def main():
    key=os.environ.get('INTERVIEW_TEST_STEP_KEY','')
    if not key: raise SystemExit('A temporary INTERVIEW_TEST_STEP_KEY environment variable is required.')
    auth=request('/auth/register',body={'email':f'model-profile-{uuid.uuid4()}@test.dev','password':'ModelProfileTest123!','displayName':'模型配置合成验收'})
    token=auth['token']
    profile=request('/models',token,{'name':'阶跃连接验收','provider':'stepfun','baseUrl':'https://api.stepfun.com/v1','model':'step-5-preview','apiKey':key,'format':'schema'})
    del key
    pid=profile['id'];listed=request('/models',token)
    assert all('apiKey' not in p and 'secret_cipher' not in p for p in listed['profiles'])
    models=request('/models/'+pid+'/catalog',token)
    checked=request('/models/'+pid+'/check',token,{})
    for purpose in ['dialogue','grading','voice']:request('/models/routes/'+purpose,token,{'profileId':pid},method='PUT')
    status=request('/coach/ai/status',token)
    assert checked['ok'] and status['model']=='step-5-preview' and status['dialogueModel']=='step-5-preview'
    report={'email':auth['user']['email'],'profileId':pid,'catalogCount':len(models),'step5Listed':'step-5-preview' in models,'connectionOk':checked['ok'],'allRoutesSaved':len(request('/models',token)['routes'])==3,'keyNotReturned':True}
    Path('eval/out/model-profiles-live.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({k:v for k,v in report.items() if k not in ('email','profileId')},ensure_ascii=False))
if __name__=='__main__':main()
