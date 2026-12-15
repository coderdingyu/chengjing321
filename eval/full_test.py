# -*- coding: utf-8 -*-
"""完整验收探测：记录失败，不中断后续用例。"""
import json
import os
import tempfile
import traceback
import urllib.error
import urllib.request

B = "http://127.0.0.1:8080/api/v1"
results = []


def req(method, path, body=None, token=None, raw=False):
    data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
    h = {"Content-Type": "application/json; charset=utf-8"}
    if token:
        h["Authorization"] = "Bearer " + token
    r = urllib.request.Request(B + path, data=data, headers=h, method=method)
    try:
        with urllib.request.urlopen(r) as resp:
            return resp.status, json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        payload = e.read().decode("utf-8", "ignore")
        try:
            return e.code, json.loads(payload)
        except Exception:
            return e.code, {"raw": payload}


def ok(name, cond, detail=""):
    results.append({"name": name, "pass": bool(cond), "detail": detail})
    print(("PASS " if cond else "FAIL ") + name + ((" | " + detail) if detail else ""))


def case(name, fn):
    try:
        fn()
    except Exception as e:
        ok(name, False, traceback.format_exc(limit=2))


def main():
    # health
    try:
        with urllib.request.urlopen("http://127.0.0.1:8080/actuator/health") as r:
            health = json.loads(r.read().decode())
        ok("actuator.health", health.get("status") == "UP", str(health))
    except Exception as e:
        ok("actuator.health", False, str(e))
        return

    sc, login = req("POST", "/auth/login", {"email": "candidate@interviewos.dev", "password": "Candidate123!"})
    ok("auth.login.candidate", sc == 200 and login.get("success"), str(sc))
    cand = login["data"]["token"]
    cand_id = login["data"]["user"]["id"]

    sc, rec_login = req("POST", "/auth/login", {"email": "recruiter@interviewos.dev", "password": "Recruiter123!"})
    ok("auth.login.recruiter", sc == 200, str(sc))
    rec = rec_login["data"]["token"]

    # register
    email = "fulltest.%s@interviewos.dev" % os.getpid()
    sc, reg = req("POST", "/auth/register", {"email": email, "password": "Candidate123!", "displayName": "全测", "roles": ["CANDIDATE"]})
    ok("FR-ID-01.register", sc == 200 and reg.get("success"), str((sc, reg.get("message"))))
    sc, dup = req("POST", "/auth/register", {"email": email, "password": "Candidate123!", "displayName": "全测", "roles": ["CANDIDATE"]})
    ok("auth.register.duplicate.rejected", sc >= 400, str((sc, dup.get("message"))))

    # no token
    sc, noauth = req("GET", "/interviews")
    ok("auth.protected.401", sc == 401, str(sc))

    # consent
    sc, no_mic = req("POST", "/consents", {"mode": "PRACTICE", "micOk": False, "cameraOk": True, "transcriptOk": True, "metricsOk": True, "recordingOk": False}, cand)
    ok("FR-CN-02.mic.required", sc >= 400, str((sc, no_mic.get("message"))))
    sc, c1 = req("POST", "/consents", {"mode": "PRACTICE", "micOk": True, "cameraOk": False, "transcriptOk": True, "metricsOk": True, "recordingOk": False}, cand)
    ok("FR-CN-01.practice.consent", sc == 200 and c1["data"]["cameraOk"] is False, str(c1.get("data")))
    sc, c2 = req("POST", "/consents", {"mode": "ASSESSMENT", "micOk": True, "cameraOk": True, "transcriptOk": True, "metricsOk": True, "recordingOk": False}, cand)
    ok("FR-CN-01.assessment.independent", sc == 200, str(c2.get("data", {}).get("mode")))

    # interview without consent for ONEWAY
    sc, bad = req("POST", "/interviews", {"mode": "ONEWAY", "targetTitle": "x", "targetJd": "y"}, cand)
    ok("FR-CN-01.block.without.consent", sc == 403, str((sc, bad.get("message"))))

    # resume
    boundary = "----fulltest"
    text = "林澄\n技能：Java Spring Redis\n项目：交易链路限流\n经历：三年后端"
    body = (
        "--{b}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"cv.txt\"\r\nContent-Type: text/plain\r\n\r\n{t}\r\n--{b}--\r\n"
    ).format(b=boundary, t=text).encode("utf-8")
    h = {"Content-Type": "multipart/form-data; boundary=" + boundary, "Authorization": "Bearer " + cand}
    r = urllib.request.Request(B + "/resumes", data=body, headers=h, method="POST")
    try:
        with urllib.request.urlopen(r) as resp:
            resume = json.loads(resp.read().decode())["data"]
        ok("FR-CV-01.upload.parse", "Java" in resume.get("profileJson", "") or "Redis" in resume.get("profileJson", ""), resume.get("profileJson", "")[:200])
        sc, upd = req("PUT", "/resumes/" + resume["id"], {"profileJson": '{"skills":["Java","Redis"],"projects":"限流"}'}, cand)
        ok("FR-CV-01.profile.edit", sc == 200 and "Redis" in upd["data"]["profileJson"], str(sc))
        resume_id = resume["id"]
    except Exception as e:
        ok("FR-CV-01.upload.parse", False, str(e))
        resume_id = None

    # jobs
    sc, jobs = req("GET", "/job-roles", token=rec)
    ok("FR-RP-01.list", sc == 200 and len(jobs.get("data", [])) >= 1, str(len(jobs.get("data", []))))
    job = jobs["data"][0]
    sc, cat = req("GET", "/job-roles/catalog", token=cand)
    ok("FR-RP-05.catalog", sc == 200 and len(cat.get("data", [])) >= 1, str(sc))
    sc, draft_iv = req("POST", "/interviews", {"mode": "PRACTICE", "targetTitle": "草稿岗", "targetJd": "自建草稿"}, cand)
    if sc == 200:
        did = draft_iv["data"]["id"]
        req("POST", "/interviews/%s/ready" % did, {"baseline": {"gazeOnCamera": 0.7, "wpm": 140, "durationSec": 15}, "deviceIssues": []}, cand)
        sc, dview = req("GET", "/interviews/%s" % did, token=cand)
        draft_job = (dview.get("data") or {}).get("jobRoleId")
        sc, cat2 = req("GET", "/job-roles/catalog", token=cand)
        cat_ids = [j["id"] for j in cat2.get("data", [])]
        ok("FR-RP-05.catalog.excludes.draft", draft_job and draft_job not in cat_ids, str((draft_job, cat_ids[:4])))
    else:
        ok("FR-RP-05.catalog.excludes.draft", False, str((sc, draft_iv.get("message"))))
    sc, gen = req("POST", "/job-roles/%s/competencies/generate" % job["id"], {}, rec)
    ok("FR-RP-02.generate", sc == 200 and 4 <= len(gen["data"].get("competencies", [])) <= 8, str(len(gen.get("data", {}).get("competencies", []))))
    ids1 = [c["id"] for c in gen["data"].get("competencies", [])]
    sc, gen2 = req("POST", "/job-roles/%s/competencies/generate" % job["id"], {}, rec)
    ids2 = [c["id"] for c in (gen2.get("data") or {}).get("competencies", [])]
    ok("FR-RP-02.generate.keeps.ids", sc == 200 and ids1 == ids2, str((ids1, ids2)))
    bars_ok = all(c.get("bars1") and c.get("bars5") for c in gen["data"]["competencies"])
    ok("FR-RP-03.bars", bars_ok, "")
    sc, upd_job = req("PUT", "/job-roles/" + job["id"], {"title": job["title"], "level": "中级", "jd": job["jd"] + " 更新", "durationMinutes": 30}, rec)
    ok("FR-RP-01.update", sc == 200, str((sc, upd_job.get("message"))))

    # practice interview on recruiter job
    sc, iv = req("POST", "/interviews", {"mode": "PRACTICE", "jobRoleId": job["id"], "resumeId": resume_id, "targetTitle": "后端", "targetJd": "高并发"}, cand)
    ok("FR-INT-01.create.practice", sc == 200 and iv["data"]["mode"] == "PRACTICE", str(sc))
    iid = iv["data"]["id"]
    sc, rdy = req("POST", "/interviews/%s/ready" % iid, {"baseline": {"gazeOnCamera": 0.7, "wpm": 140, "durationSec": 15}, "deviceIssues": ["MEDIA_DENIED"]}, cand)
    ok("FR-INT-11/12.ready.baseline", sc == 200 and rdy["data"]["status"] == "READY", str(rdy.get("data", {}).get("status")))
    sc, st = req("POST", "/interviews/%s/start" % iid, {}, cand)
    ok("FR-INT-02.start", sc == 200, str(sc))
    sc, illegal = req("POST", "/interviews/%s/start" % iid, {}, cand)
    ok("FR-INT-02.illegal.409", sc == 409, str((sc, illegal.get("message"))))

    sc, pause = req("POST", "/interviews/%s/pause" % iid, {}, cand)
    ok("FR-INT-07.practice.pause", sc == 200 and pause["data"]["status"] == "PAUSED", str(pause.get("data", {}).get("status")))
    sc, blocked = req("POST", "/interviews/%s/turns" % iid, {"text": "x", "startedMs": 0, "endedMs": 10}, cand)
    ok("FR-INT-02.turn.while.paused.409", sc == 409, str((sc, blocked.get("message"))))
    sc, resu = req("POST", "/interviews/%s/resume" % iid, {}, cand)
    ok("FR-INT-07.practice.resume", sc == 200, str(sc))

    sc, rst = req("GET", "/interviews/%s/restore" % iid, token=cand)
    ok("FR-INT-08.restore", sc == 200 and rst["data"]["session"]["restoreMinutes"] == 30, str(rst.get("data", {}).get("session", {}).get("restoreMinutes")))

    # vision without camera consent
    sc, vis = req("POST", "/interviews/%s/signals/vision" % iid, {"imageBase64": "data:image/jpeg;base64,AAAA"}, cand)
    ok("FR-VS-01.no.camera.zero.request", sc == 403, str((sc, vis.get("message"))))

    # assessment retry forbidden
    req("POST", "/consents", {"mode": "ASSESSMENT", "micOk": True, "cameraOk": False, "transcriptOk": True, "metricsOk": True, "recordingOk": False}, cand)
    sc, ass = req("POST", "/interviews", {"mode": "ASSESSMENT", "jobRoleId": job["id"], "targetTitle": "后端", "targetJd": "高并发"}, cand)
    aid = ass["data"]["id"]
    req("POST", "/interviews/%s/ready" % aid, {"baseline": {"gazeOnCamera": 0.7}, "deviceIssues": []}, cand)
    req("POST", "/interviews/%s/start" % aid, {}, cand)
    sc, retry = req("POST", "/interviews/%s/turns" % aid, {"text": "当时背景我负责实现结果提升。", "startedMs": 0, "endedMs": 20000, "retry": True}, cand)
    ok("FR-INT-07.assessment.retry.403", sc == 403, str((sc, retry.get("message"))))
    sc, apause = req("POST", "/interviews/%s/pause" % aid, {}, cand)
    ok("FR-INT-07.assessment.pause.403", sc == 403, str((sc, apause.get("message"))))

    # full scoring practice
    answers = [
        "当时项目高峰 QPS 到 20000，我负责把查询改成 Redis 预聚合，结果 P99 从 800ms 降到 120ms。",
        "背景是交易链路，我设计限流和降级，结果压测后成功率仍有 99%。",
        "项目里我和产品对齐后砍掉报表，我推进调度改造，结果晚高峰不再积压。",
        "当时有冲突，我负责对齐值班手册，结果重复故障下降。",
        "当时做技术方案评审，我负责把权衡写成决策记录，结果评审周期从两周降到三天。",
        "没有其他问题，谢谢。当时背景项目我负责实现结果提升完成。",
    ]
    report = None
    decisions = []
    for a in answers:
        sc, turn = req("POST", "/interviews/%s/turns" % iid, {"text": a, "startedMs": 1000, "endedMs": 26000}, cand)
        decisions.append((sc, (turn.get("data") or {}).get("decision")))
        if (turn.get("data") or {}).get("done"):
            report = turn["data"]["report"]
            break
    if report is None:
        sc, report_wrap = req("POST", "/interviews/%s/end" % iid, {}, cand)
        report = report_wrap.get("data")
    ok("FR-SC.finalize", report is not None and report.get("hiringScore") is not None, str((report or {}).get("hiringScore")))
    if report:
        dims = {i["dimension"] for i in report["hiringLedger"]["items"]}
        ok("FR-SC-04.visual.excluded", report.get("visualExcludedFromHiring") is True and "VISUAL" not in dims, str(dims))
        names = [i["competencyName"] for i in report["hiringLedger"]["items"]]
        ok("FR-SC.competency.names", all(n != "CONTENT" for n in names if n), str(names))
        uncovered = [i for i in report["hiringLedger"]["items"] if i["status"] == "UNCOVERED"]
        uncovered_ok = all(i.get("score") in (None,) and i.get("evidence") in ([], None) or i.get("score") is None for i in uncovered)
        ok("FR-SC.uncovered.null.score", all(i.get("score") is None for i in uncovered), str([(i["competencyName"], i.get("score"), i.get("status")) for i in uncovered]))
        ev_ok = all(i.get("evidence") for i in report["hiringLedger"]["items"] if i["status"] == "SCORED")
        ok("FR-SC-01.evidence.required", ev_ok, "")
        ok("FR-SC-08.training", bool(report.get("trainingPlan")), str(report.get("trainingPlan")))
        weak_names = report.get("trainingPlan") or []
        ok("FR-SC-08.training.uses.human.name", not any(len(t) > 20 and "-" in t and t.count("-") >= 4 for t in weak_names), str(weak_names))
        ok("FR-SC-02.delivery.separate", "deliveryLedger" in report, str(report.get("deliveryScore")))
        quotes = [e.get("quote") for i in report["hiringLedger"]["items"] for e in (i.get("evidence") or [])]
        ok("FR-SC-05.quote.present", any(quotes), str(quotes[:1]))
        replay = report.get("replay") or {}
        sc, rpt = req("GET", "/interviews/%s/report" % iid, token=cand)
        ok("FR-AU-01.view.report", sc == 200, str(sc))
        ok("FR-SC-07.replay", bool((rpt.get("data") or {}).get("replay", {}).get("questions")), str(list((rpt.get("data") or {}).get("replay", {}).keys())))

    # recruiter
    sc, cands = req("GET", "/recruiter/job-roles/%s/candidates" % job["id"], token=rec)
    ok("FR-RC-01.pipeline", sc == 200 and any(c["id"] == iid for c in cands.get("data", [])), str((sc, len(cands.get("data", [])))))
    if cands.get("data"):
        row = next((c for c in cands["data"] if c["id"] == iid), cands["data"][0])
        ok("FR-RC-01.scores.separated", row.get("visualExcludedFromHiring") is True and "hiringScore" in row, str(row))
    sc, cmp = req("GET", "/recruiter/compare?left=%s&right=%s" % (iid, iid), token=rec)
    ok("FR-RC-02.compare", sc == 200 and "left" in cmp.get("data", {}), str(sc))
    item_id = report["hiringLedger"]["items"][0]["id"] if report else None
    if item_id:
        sc, noreason = req("POST", "/recruiter/scores/%s/override" % item_id, {"score": 70, "reason": ""}, rec)
        ok("FR-RC-03.reason.required", sc >= 400, str((sc, noreason.get("message"))))
        sc, ov = req("POST", "/recruiter/scores/%s/override" % item_id, {"score": 91, "reason": "复核：结果可验证"}, rec)
        ok("FR-RC-03.override", sc == 200 and ov["data"].get("modelScore") is not None, str(ov.get("data")))
        sc, exp = req("GET", "/recruiter/interviews/%s/export" % iid, token=rec)
        ok("FR-AU-01.export", sc == 200, str(sc))
        sc, audits = req("GET", "/recruiter/audits?targetType=score_item&targetId=" + item_id, token=rec)
        ok("FR-AU-01.audit.override", sc == 200 and any(a["action"] == "OVERRIDE_SCORE" for a in audits.get("data", [])), str([a["action"] for a in audits.get("data", [])][:5]))

    # eval
    sc, ev = req("POST", "/internal/eval/run", {}, rec)
    ok("FR-EV-01.goldens9", sc == 200 and len(ev["data"].get("goldens", [])) == 9, str(len((ev.get("data") or {}).get("goldens", []))))
    ok("FR-EV-04.forbidden.empty", ev.get("data", {}).get("forbiddenHits") == "", str(ev.get("data", {}).get("forbiddenHits")))
    means = {g["tier"]: g["mean"] for g in ev.get("data", {}).get("goldens", [])}
    excellent = [g["mean"] for g in ev.get("data", {}).get("goldens", []) if g["tier"] == "优秀"]
    empty = [g["mean"] for g in ev.get("data", {}).get("goldens", []) if g["tier"] == "空话"]
    if excellent and empty:
        ok("FR-EV.excellent.beats.empty", sum(excellent) / len(excellent) > sum(empty) / len(empty), str((excellent, empty)))

    # candidate cannot recruiter
    sc, deny = req("GET", "/recruiter/job-roles/%s/candidates" % job["id"], token=cand)
    ok("FR-ID-02.role.guard", sc == 403, str(sc))

    # invalid mode
    sc, badmode = req("POST", "/interviews", {"mode": "HACK", "targetTitle": "x", "targetJd": "y"}, cand)
    ok("FR-INT-01.invalid.mode", sc >= 400, str((sc, badmode.get("message"))))

    # metrics
    try:
        r = urllib.request.Request(
            "http://127.0.0.1:8080/actuator/metrics",
            headers={"Authorization": "Bearer " + rec},
        )
        with urllib.request.urlopen(r) as resp:
            m = json.loads(resp.read().decode())
        names = m.get("names", [])
        ok("FR-EV-03.metrics", any("interviewos" in n for n in names) or "jvm.memory.used" in names, str([n for n in names if "interviewos" in n][:8]))
    except Exception as e:
        ok("FR-EV-03.metrics", False, str(e))

    failed = [x for x in results if not x["pass"]]
    print("SUMMARY %s/%s failed=%s" % (len(results) - len(failed), len(results), len(failed)))
    out = os.path.join(os.path.dirname(__file__), "full_test_result.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"results": results, "failed": failed}, f, ensure_ascii=False, indent=2)
    print("wrote", out)


if __name__ == "__main__":
    main()
