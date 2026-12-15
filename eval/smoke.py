# -*- coding: utf-8 -*-
import json
import urllib.error
import urllib.request

B = "http://127.0.0.1:8080/api/v1"


def req(method, path, body=None, token=None):
    data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
    h = {"Content-Type": "application/json; charset=utf-8"}
    if token:
        h["Authorization"] = "Bearer " + token
    r = urllib.request.Request(B + path, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(r) as resp:
            return json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        print("HTTP", e.code, path, e.read().decode("utf-8", "ignore"))
        raise


def main():
    login = req("POST", "/auth/login", {"email": "candidate@interviewos.dev", "password": "Candidate123!"})
    tok = login["data"]["token"]
    catalog = req("GET", "/job-roles/catalog", token=tok)["data"]
    job_id = catalog[0]["id"] if catalog else None
    req(
        "POST",
        "/consents",
        {"mode": "PRACTICE", "micOk": True, "cameraOk": True, "transcriptOk": True, "metricsOk": True, "recordingOk": False},
        tok,
    )
    iv = req(
        "POST",
        "/interviews",
        {"mode": "PRACTICE", "jobRoleId": job_id, "targetTitle": "Backend", "targetJd": "high concurrency"},
        tok,
    )["data"]
    req("POST", f"/interviews/{iv['id']}/ready", {"baseline": {"gazeOnCamera": 0.7, "wpm": 140, "durationSec": 15}, "deviceIssues": []}, tok)
    req("POST", f"/interviews/{iv['id']}/start", {}, tok)
    answers = [
        "当时项目高峰 QPS 到 20000，我负责把查询改成 Redis 预聚合，结果 P99 从 800ms 降到 120ms。",
        "背景是交易链路，我设计限流和降级，结果压测后成功率仍有 99%。",
        "项目里我和产品对齐后砍掉报表，我推进调度改造，结果晚高峰不再积压。",
        "当时有冲突，我负责对齐值班手册，结果重复故障下降。",
        "没有其他问题，谢谢。我完成了这次面试。当时背景项目我负责实现结果提升完成。",
    ]
    report = None
    for a in answers:
        r = req("POST", f"/interviews/{iv['id']}/turns", {"text": a, "startedMs": 0, "endedMs": 25000}, tok)["data"]
        print("turn", r.get("done"), (r.get("decision") or {}).get("reasonCode"))
        if r.get("done"):
            report = r["report"]
            break
    if report is None:
        report = req("POST", f"/interviews/{iv['id']}/end", {}, tok)["data"]
    print("hiring", report["hiringScore"], "exclude", report["visualExcludedFromHiring"], "plan", report.get("trainingPlan"))
    dims = {i["dimension"] for i in report["hiringLedger"]["items"]}
    assert report["visualExcludedFromHiring"] is True
    assert "VISUAL" not in dims
    assert float(report["hiringScore"]) >= 70
    assert report.get("trainingPlan")
    names = {i["competencyName"] for i in report["hiringLedger"]["items"]}
    assert "CONTENT" not in names or any(n != "CONTENT" for n in names)

    rt = req("POST", "/auth/login", {"email": "recruiter@interviewos.dev", "password": "Recruiter123!"})["data"]["token"]
    ev = req("POST", "/internal/eval/run", {}, rt)["data"]
    print("eval", len(ev["goldens"]), ev["forbiddenHits"])
    assert ev["forbiddenHits"] == ""
    cands = req("GET", f"/recruiter/job-roles/{job_id}/candidates", token=rt)["data"]
    assert any(c["id"] == iv["id"] for c in cands)
    item_id = report["hiringLedger"]["items"][0]["id"]
    ov = req("POST", f"/recruiter/scores/{item_id}/override", {"score": 91, "reason": "复核：结果可验证"}, rt)["data"]
    assert ov["overrideReason"]
    req("GET", f"/recruiter/compare?left={iv['id']}&right={iv['id']}", token=rt)
    req("GET", f"/recruiter/interviews/{iv['id']}/export", token=rt)
    audits = req("GET", f"/recruiter/audits?targetType=score_item&targetId={item_id}", token=rt)["data"]
    assert any(a["action"] == "OVERRIDE_SCORE" for a in audits)
    print("SMOKE_OK")


if __name__ == "__main__":
    main()
