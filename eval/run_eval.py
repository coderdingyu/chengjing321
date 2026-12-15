"""FR-EV-02 调用后端评测门禁。需招聘官 JWT。"""
import json
import os
import urllib.request

BASE = os.environ.get("API", "http://127.0.0.1:8080/api/v1")


def post(path: str, body: dict, token: str | None = None) -> dict:
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {})},
        method="POST",
    )
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode())


def main() -> None:
    login = post("/auth/login", {"email": "recruiter@interviewos.dev", "password": "Recruiter123!"})
    token = login["data"]["token"]
    report = post("/internal/eval/run", {}, token)
    out = os.path.join(os.path.dirname(__file__), "last-report.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print("wrote", out)


if __name__ == "__main__":
    main()
