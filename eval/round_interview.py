"""FR-RESUME-01/FR-ROUND-01..05: opt-in real-model acceptance, synthetic text only.

Run after starting the local service: python eval/round_interview.py --live.
Creates a separate test account; never reads API keys or captures audio/video.
"""
import argparse
import json
import time
import urllib.request
import uuid
from pathlib import Path
from coach_quality import BASE, request

RUBRIC = "interview-six-v1.0"
PASSWORD = "RoundQa20260930!"  # Disposable local test account, never a production credential.
RESUME = "功能验收合成材料，非真实履历。\n项目经历\n我负责课程二手交易平台的商品查询接口，用慢查询日志定位排序扫描，补充联合索引和唯一排序键，通过分页回归与压测验证结果。缓存由同学实现。"
ANSWER = "这是功能验收的合成练习：我负责课程二手交易平台的商品查询接口，先用慢查询日志发现排序扫描，再通过执行计划确认索引没有覆盖。我比较了联合索引和缓存，选择先补充联合索引与唯一排序键，因为缓存会增加一致性成本。在同一数据集下进行了三轮压测和分页回归，确认没有跨页重复或缺失。但还没有验证真实线上负载和写入成本。缓存由同学负责，不是我实现的。"


def upload(token):
    boundary = "test-" + uuid.uuid4().hex
    body = (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="synthetic-resume.txt"\r\nContent-Type: text/plain\r\n\r\n{RESUME}\r\n--{boundary}--\r\n').encode()
    req = urllib.request.Request(BASE + "/resumes", data=body, headers={"Authorization": "Bearer " + token, "Content-Type": "multipart/form-data; boundary=" + boundary})
    with urllib.request.urlopen(req, timeout=30) as response:
        return json.load(response)["data"]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true")
    parser.add_argument("--resume", action="store_true", help="Retry the saved synthetic room after a fix")
    args = parser.parse_args()
    if not args.live:
        print("SKIPPED: --live required for real model calls")
        return
    if args.resume:
        meta = json.loads(Path("eval/out/round-interview-session.json").read_text(encoding="utf-8"))
        rid = meta["roomId"]
        token = request("/auth/login", body={"email": meta["email"], "password": PASSWORD})["token"]
        request(f"/immersive/{rid}/review-retry", token, {})
    else:
        email = "round-qa-" + uuid.uuid4().hex[:12] + "@test.dev"
        auth = request("/auth/register", body={"email": email, "password": PASSWORD, "displayName": "三轮面试合成验收"})
        token = auth["token"]
        resume = upload(token)
        confirmed = request("/resumes/" + resume["id"] + "/confirm", token, {"text": RESUME})
        assert json.loads(confirmed["profileJson"])["confirmed"]
        room = request("/immersive", token, {"scenarioId": "backend-incident", "level": "校招 / 初级", "minutes": 30, "roundMode": "ALL", "interviewerId": "auto", "style": "natural", "resumeId": resume["id"]})
        rid = room["id"]
        assert room["totalStages"] == 9 and len(room["report"]["dimensions"]) == 6
        room = request(f"/immersive/{rid}/next", token, {})
        assert room["stage"]["sourceQuote"] in RESUME
        Path("eval/out").mkdir(parents=True, exist_ok=True)
        meta = {"email": email, "roomId": rid, "url": f"http://127.0.0.1:8080/immersive/{rid}"}
        Path("eval/out/round-interview-session.json").write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
        print(json.dumps({"created": meta, "resumeConfirmed": True}, ensure_ascii=False), flush=True)
        started = time.monotonic()
        job = request(f"/immersive/{rid}/turns", token, {"questionId": room["question"]["id"], "text": ANSWER, "intent": "ANSWER", "requestId": str(uuid.uuid4())})
        while job["status"] in ("QUEUED", "RUNNING") and time.monotonic() - started < 100:
            time.sleep(2)
            job = request("/immersive/jobs/" + job["id"], token)
        assert job["status"] == "COMPLETED", job.get("error")
        room = request("/immersive/" + rid, token)
        print(json.dumps({"dialogue": job["status"], "seconds": round(time.monotonic() - started, 1), "answers": len(room["answers"])}), flush=True)
        for _ in range(6):
            room = request(f"/immersive/{rid}/next", token, {})
        assert room["stage"]["round"] == 3 and room["stage"]["persona"] == "hr"
        request(f"/immersive/{rid}/end", token, {})
    started = time.monotonic()
    while time.monotonic() - started < 220:
        room = request("/immersive/" + rid, token)
        if not any(a["gradeStatus"] == "QUEUED" for a in room["answers"]):
            break
        time.sleep(3)
    answer = room["answers"][0]
    assert answer["gradeStatus"] == "COMPLETED", answer.get("gradeError")
    feedback = answer["feedback"]
    assert feedback["rubricVersion"] == RUBRIC and len(feedback["dimensions"]) == 6
    assert feedback["calibration"]["method"] == "AI_SECOND_PASS"
    assert all(d["score"] is None or (d["quote"] and d["quote"] in ANSWER) for d in feedback["dimensions"])
    report = request(f"/immersive/{rid}/report", token)
    assert len(report["rounds"]) == 3 and report["pending"] == 0
    assert report["rounds"][1]["answered"] == 0 and all(d["score"] is None for d in report["rounds"][1]["dimensions"])
    rehearsal = request("/coach/practices", token, {"mode": "RECALL", "sourceKind": "IMMERSIVE", "sourcePracticeId": rid, "sourceAttemptId": answer["id"]})
    assert rehearsal["rubricVersion"] == RUBRIC
    result = {**meta, "rubricVersion": RUBRIC, "secondPass": True, "exactEvidence": True, "report": report, "feedback": feedback, "sameRubricRehearsal": True, "note": "Synthetic text only. Native live audio not tested."}
    Path("eval/out/round-interview-live.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"result": "PASS", "rubricVersion": RUBRIC, "secondPass": True, "exactEvidence": True, "rounds": 3, "sameRubricRehearsal": True}), flush=True)


if __name__ == "__main__":
    main()
