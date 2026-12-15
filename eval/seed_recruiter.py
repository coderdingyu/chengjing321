# -*- coding: utf-8 -*-
import json
import urllib.request

B = "http://127.0.0.1:8080/api/v1"


def req(method, path, body=None, token=None):
    data = None if body is None else json.dumps(body, ensure_ascii=False).encode()
    h = {"Content-Type": "application/json; charset=utf-8"}
    if token:
        h["Authorization"] = "Bearer " + token
    r = urllib.request.Request(B + path, data=data, headers=h, method=method)
    with urllib.request.urlopen(r) as resp:
        return json.loads(resp.read().decode())


def run_one(tok, job):
    iv = req("POST", "/interviews", {"mode": "PRACTICE", "jobRoleId": job, "targetTitle": "Backend", "targetJd": "x"}, tok)["data"]
    req("POST", f"/interviews/{iv['id']}/ready", {"baseline": {"gazeOnCamera": 0.7, "wpm": 140}, "deviceIssues": []}, tok)
    req("POST", f"/interviews/{iv['id']}/start", {}, tok)
    answers = [
        "当时项目高峰 QPS 到 20000，我负责把查询改成 Redis 预聚合，结果 P99 从 800ms 降到 120ms。",
        "背景是交易链路，我设计限流和降级，结果压测后成功率仍有 99%。",
        "项目里我和产品对齐后砍掉报表，我推进调度改造，结果晚高峰不再积压。",
        "当时有冲突，我负责对齐值班手册，结果重复故障下降。",
        "没有其他问题，谢谢。当时背景项目我负责实现结果提升完成。",
    ]
    for a in answers:
        r = req("POST", f"/interviews/{iv['id']}/turns", {"text": a, "startedMs": 0, "endedMs": 25000}, tok)["data"]
        if r.get("done"):
            break
    else:
        req("POST", f"/interviews/{iv['id']}/end", {}, tok)
    return iv["id"]


def main():
    rt = req("POST", "/auth/login", {"email": "recruiter@interviewos.dev", "password": "Recruiter123!"})["data"]["token"]
    job = req("GET", "/job-roles", token=rt)["data"][0]["id"]
    tok = req("POST", "/auth/login", {"email": "candidate@interviewos.dev", "password": "Candidate123!"})["data"]["token"]
    req("POST", "/consents", {"mode": "PRACTICE", "micOk": True, "cameraOk": False, "transcriptOk": True, "metricsOk": True, "recordingOk": False}, tok)
    ids = [run_one(tok, job), run_one(tok, job)]
    print("job", job)
    print("ids", ids)
    print(req("GET", f"/recruiter/job-roles/{job}/candidates", token=rt)["data"])


if __name__ == "__main__":
    main()
