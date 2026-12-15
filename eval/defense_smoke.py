"""NFR-DEF-02: opt-in local runtime acceptance using disposable synthetic accounts.

python eval/defense_smoke.py --live
Makes a small number of real text-model calls. Never captures a microphone/camera,
reads API keys, or writes account passwords/tokens to disk. Deletes its own fixtures.
"""
import argparse
import json
import secrets
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

BASE = "http://127.0.0.1:8080/api/v1"
RUBRIC = "interview-six-v1.0"
TEXT = "这是验收用的合成经历。我负责课程二手交易平台的查询接口，用执行计划发现排序扫描，比较了联合索引和缓存两种方案。考虑到缓存一致性成本，先补充联合索引与唯一排序键，通过相同数据集的分页回归核对重复与缺失。结果仅覆盖课程数据，还没有在真实线上负载中验证；缓存由同学负责，不属于我的成果。"


def request(method, path, body=None, token=None, expected=200):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(BASE + path, data=None if body is None else json.dumps(body, ensure_ascii=False).encode(), headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=120) as response:
            code, result = response.status, json.load(response)
    except urllib.error.HTTPError as error:
        code, result = error.code, json.load(error)
    if code != expected:
        raise RuntimeError(f"{method} {path}: expected {expected}, received {code}, code={result.get('code')}")
    return result.get("data")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", help="authorize the synthetic text-model check")
    args = parser.parse_args()
    if not args.live:
        parser.error("Pass --live to run real text-model acceptance against the local service")
    accounts = []
    result = {"passed": False, "checks": [], "microphoneCaptured": False}

    def account():
        password = secrets.token_urlsafe(24) + "A1!"
        auth = request("POST", "/auth/register", {"email": f"defense-{uuid.uuid4().hex}@test.dev", "password": password, "displayName": "答辩合成验收"})
        accounts.append((auth["token"], password))
        return auth["token"]

    def passed(name):
        result["checks"].append(name)
        print("PASS " + name, flush=True)

    def turn(room, intent, text):
        path = "/immersive/" + room["id"]
        job = request("POST", path + "/turns", {"questionId": room["question"]["id"], "text": text, "intent": intent, "requestId": str(uuid.uuid4())}, token)
        deadline = time.monotonic() + 140
        while time.monotonic() < deadline:
            current = request("GET", "/immersive/jobs/" + job["id"], token=token)
            if current["status"] == "FAILED":
                raise RuntimeError("Synthetic interview turn failed; original text remains in the test account")
            if current["status"] == "COMPLETED":
                return request("GET", path, token=token)
            time.sleep(1)
        raise RuntimeError("Synthetic turn timed out")

    try:
        token = account()
        status = request("GET", "/coach/ai/status", token=token)
        assert status["configured"] and status["connections"]["grading"]["state"] == "NOT_CHECKED"
        request("POST", "/coach/ai/check", token=token)
        status = request("GET", "/coach/ai/status", token=token)
        assert status["connections"]["grading"]["state"] == "AVAILABLE"
        assert status["connections"]["dialogue"]["state"] == "NOT_CHECKED"
        passed("real_text_connection_is_separate_from_configuration_and_live")

        room = request("POST", "/immersive", {"scenarioId": "backend-incident", "roundMode": "ALL", "minutes": 15, "level": "校招 / 初级"}, token)
        path = "/immersive/" + room["id"]
        request("PUT", path + "/draft", {"questionId": room["question"]["id"], "text": TEXT}, token)
        before = request("GET", path, token=token)
        request("POST", path + "/next", token=token, expected=409)
        after = request("GET", path, token=token)
        assert after["draft"] == TEXT and before["version"] == after["version"] and before["question"] == after["question"] and not after["answers"]
        passed("next_keeps_unsent_draft_question_and_version")
        request("PUT", path + "/draft", {"questionId": room["question"]["id"], "text": ""}, token)
        room = turn(room, "CLARIFY", "我没有正式工作经历，可以使用课程项目来介绍吗？")
        assert room["index"] == 0 and not room["answers"]
        passed("clarification_does_not_count_as_an_answer")
        room = turn(room, "ANSWER", TEXT)
        assert len(room["answers"]) == 1
        room = request("POST", path + "/end", token=token)
        deadline = time.monotonic() + 150
        while time.monotonic() < deadline:
            room = request("GET", path, token=token)
            state = room["answers"][0]["gradeStatus"]
            if state == "FAILED":
                raise RuntimeError("Real six-dimension grading failed; retry is available")
            if state == "COMPLETED":
                break
            time.sleep(1)
        assert state == "COMPLETED"
        feedback = room["answers"][0]["feedback"]
        assert feedback["rubricVersion"] == RUBRIC and len(feedback["dimensions"]) == 6
        for dimension in feedback["dimensions"]:
            if dimension["score"] is not None:
                assert dimension["quote"] and dimension["quote"] in TEXT
        passed("six_dimension_review_uses_only_actual_answer_evidence")

        attempt = room["answers"][0]["id"]
        item_body = {"sourceKind": "IMMERSIVE", "subjectId": room["id"], "attemptId": attempt}
        item = request("POST", "/coach/rehearsal", item_body, token)
        assert item["id"] == request("POST", "/coach/rehearsal", item_body, token)["id"]
        assert item["rubricVersion"] == RUBRIC and item["sourceUrl"] == path
        recall = request("POST", "/coach/rehearsal/" + item["id"] + "/start", token=token)
        assert recall["rubricVersion"] == RUBRIC and "original" not in recall and "contextHistory" not in recall
        request("POST", "/coach/practices/" + recall["id"] + "/end", token=token, expected=409)
        retried = request("POST", "/coach/practices/" + recall["id"] + "/answers", {"questionId": recall["question"]["id"], "text": TEXT + "我会下一步用相同压测脚本比较索引维护成本；这部分是计划，并非已完成的结果。", "requestId": str(uuid.uuid4())}, token)
        assert retried["status"] == "COMPLETED" and retried["answers"][0]["feedback"]["rubricVersion"] == RUBRIC
        reviews = request("GET", "/coach/rehearsal", token=token)
        assert next(value for value in reviews["items"] if value["id"] == item["id"])["reviewCount"] == 1
        story = request("POST", "/coach/stories", {"sourceKind": "IMMERSIVE", "practiceId": room["id"], "attemptId": attempt}, token)
        assert story["sourceUrl"] == path and not story["confirmed"]
        passed("interview_to_rehearsal_and_story_is_owner_scoped_and_idempotent")

        ids = {room["id"]}
        for _ in range(8):
            extra = request("POST", "/immersive", {"scenarioId": "backend-incident", "roundMode": "ALL"}, token)
            request("POST", "/immersive/" + extra["id"] + "/end", token=token)
            ids.add(extra["id"])
        seen = set()
        for page in range(3):
            history = request("GET", f"/coach/history?kind=IMMERSIVE&status=COMPLETED&size=4&page={page}", token=token)
            assert history["total"] == 9 and history["hasMore"] == (page < 2)
            for summary in history["items"]:
                assert not ({"resume", "turns", "answers", "deck", "draft"} & summary.keys())
                seen.add(summary["id"])
        assert ids == seen
        stats = request("GET", "/coach/statistics", token=token)
        assert stats["totals"]["sessions"] == 10 and stats["totals"]["answers"] == 2 and stats["totals"]["assessed"] == 2
        passed("history_paginates_past_eight_and_unified_counts_match")
        other = account()
        request("GET", path, token=other, expected=403)
        request("POST", "/coach/rehearsal", item_body, other, expected=403)
        assert request("GET", "/coach/history", token=other)["total"] == 0
        passed("other_account_cannot_read_or_rehearse_owned_interview")
        result["passed"] = True
    finally:
        result["fixtureCleanup"] = []
        for account_token, password in reversed(accounts):
            try:
                request("DELETE", "/account", {"currentPassword": password}, account_token)
                result["fixtureCleanup"].append(True)
            except Exception:
                result["fixtureCleanup"].append(False)
        result["passed"] = result["passed"] and all(result["fixtureCleanup"])
        output = Path(__file__).resolve().parent / "out" / "defense-smoke.json"
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
        print("Runtime report: eval/out/defense-smoke.json", flush=True)
    if not result["passed"]:
        raise RuntimeError("Runtime checks or synthetic account cleanup did not complete")


if __name__ == "__main__":
    main()
