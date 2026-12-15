# -*- coding: utf-8 -*-
"""NFR-ETH-02：扫描现役 C 端评分路径与防偏见守卫，确保视觉特征零渗入能力评分。"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GUARD = ROOT / "backend" / "src" / "main" / "java" / "com" / "interviewos" / "scoring" / "HiringScoreGuard.java"
COACH_ADAPTER = ROOT / "backend" / "src" / "main" / "java" / "com" / "interviewos" / "ai" / "CoachAiAdapter.java"
SIX_RUBRIC = ROOT / "backend" / "src" / "main" / "java" / "com" / "interviewos" / "ai" / "SixDimensionRubric.java"

FORBIDDEN_IN_SCORING = ["gazeOnCamera", "headStability", "affectVolatility", "engagement"]


def main() -> None:
    guard = GUARD.read_text(encoding="utf-8")
    coach = COACH_ADAPTER.read_text(encoding="utf-8")
    six = SIX_RUBRIC.read_text(encoding="utf-8")
    assert "HIRING_DIMENSIONS" in guard
    assert "assertNoVisualEvidence" in guard
    assert "assertNoVisualEvidence" in coach, "CoachAiAdapter must enforce HiringScoreGuard"
    assert "assertNoVisualEvidence" in six, "SixDimensionRubric must enforce HiringScoreGuard"
    for key in FORBIDDEN_IN_SCORING:
        assert key not in coach, f"Visual feature {key} leaked into CoachAiAdapter"
        assert key not in six, f"Visual feature {key} leaked into SixDimensionRubric"
    print("ETHICS_SCAN_OK")


if __name__ == "__main__":
    main()
