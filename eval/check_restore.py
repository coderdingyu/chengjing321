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


def main():
    tok = req("POST", "/auth/login", {"email": "candidate@interviewos.dev", "password": "Candidate123!"})["data"]["token"]
    req("POST", "/consents", {"mode": "PRACTICE", "micOk": True, "cameraOk": False, "transcriptOk": True, "metricsOk": True, "recordingOk": False}, tok)
    iv = req("POST", "/interviews", {"mode": "PRACTICE", "targetTitle": "Restore", "targetJd": "x"}, tok)["data"]
    req("POST", f"/interviews/{iv['id']}/ready", {"baseline": {"gazeOnCamera": 0.7, "wpm": 140, "durationSec": 15}, "deviceIssues": ["MEDIA_DENIED"]}, tok)
    req("POST", f"/interviews/{iv['id']}/start", {}, tok)
    req("POST", f"/interviews/{iv['id']}/turns", {"text": "当时项目高峰 QPS 到 20000，我负责 Redis，结果 P99 下降。", "startedMs": 0, "endedMs": 20000}, tok)
    restored = req("GET", f"/interviews/{iv['id']}/restore", token=tok)["data"]
    assert restored["session"]["status"] == "IN_PROGRESS"
    assert restored["runtime"].get("questionIndex") is not None
    assert restored["question"]["prompt"]
    assert restored["session"]["restoreMinutes"] == 30
    print("RESTORE_OK", restored["runtime"].get("questionIndex"), restored["question"]["qtype"])


if __name__ == "__main__":
    main()
