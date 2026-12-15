import { useEffect, useState } from "react";
import { AlertTriangle, CalendarClock, CheckCircle2, Sparkles, Target } from "lucide-react";
import { api } from "../api";
import { Button, Card, Tag } from "../ui/core";
import type { GapAnalysis } from "./types";

const DAY_PRESETS = [3, 7, 14, 30];

export function GapAnalysisCard({
  initialData,
  resumeId,
  resumeText,
  jd,
  targetRole,
  compact = false,
}: {
  initialData?: GapAnalysis;
  resumeId?: string;
  resumeText?: string;
  jd?: string;
  targetRole?: string;
  compact?: boolean;
}) {
  const [result, setResult] = useState<GapAnalysis | undefined>(initialData);
  const [days, setDays] = useState<number>(initialData?.daysUntilInterview || 7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setResult(initialData);
    if (initialData?.daysUntilInterview) {
      setDays(initialData.daysUntilInterview);
    }
  }, [initialData]);

  const canAnalyze =
    Boolean(resumeId) || (resumeText?.trim().length || 0) >= 12 || (jd?.trim().length || 0) >= 12;

  async function runAnalysis(targetDays = days) {
    if (!canAnalyze) return;
    setBusy(true);
    setError("");
    try {
      const data = await api<GapAnalysis>("/coach/gap-analysis", {
        method: "POST",
        body: JSON.stringify({
          resumeId: resumeId || null,
          resumeText: resumeText || "",
          jd: jd || "",
          target: targetRole || "",
          daysUntilInterview: targetDays,
        }),
      });
      setResult(data);
    } catch (e) {
      setError((e as Error).message || "诊断失败，请稍后重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card
      className={`${compact ? "rounded-2xl p-4" : "rounded-xl4 p-5 sm:p-6"} border border-line bg-surface shadow-soft space-y-4`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-coral-700 bg-coral-50 px-2.5 py-0.5 rounded-full">
              <Target size={13} />
              简历 × JD 匹配度与盲区诊断
            </span>
            {result?.matchScore != null && (
              <Tag tone={result.matchScore >= 70 ? "mint" : result.matchScore >= 45 ? "butter" : "coral"}>
                核心技能命中 {result.matchScore}%
              </Tag>
            )}
          </div>
          <p className="text-[13px] text-ink-2 leading-relaxed">
            {result?.summary ||
              "对照目标岗位 JD 自动扫描简历缺口与缺少量化指标的陈述，并生成倒计时备考冲刺路线。"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-cream border border-line text-[11.5px]">
            <CalendarClock size={12} className="ml-1.5 text-ink-3" />
            <span className="text-ink-3 mr-0.5 hidden sm:inline">距面试</span>
            {DAY_PRESETS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setDays(d);
                  if (result && canAnalyze) void runAnalysis(d);
                }}
                className={`h-6 px-2 rounded-full font-semibold transition ${
                  days === d
                    ? "bg-surface text-coral-700 shadow-soft"
                    : "text-ink-3 hover:text-ink"
                }`}
              >
                {d}天
              </button>
            ))}
          </div>
          <Button
            type="button"
            size="sm"
            variant={result ? "outline" : "accent"}
            loading={busy}
            disabled={!canAnalyze}
            icon={<Sparkles size={13} />}
            onClick={() => void runAnalysis(days)}
          >
            {result ? "重新诊断" : "一键诊断盲区"}
          </Button>
        </div>
      </div>

      {error && (
        <p className="text-[12.5px] text-coral-700 bg-coral-50 border border-coral-200 rounded-xl px-3 py-2">
          {error}
        </p>
      )}

      {result && (
        <div className="space-y-4 pt-1 border-t border-line/70">
          {/* Matched vs Missing skills */}
          {(result.matchedSkills.length > 0 || result.missingFromResume.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-2xl bg-mint-50/45 border border-mint-100 p-3.5 space-y-2">
                <div className="text-[12px] font-semibold text-mint-700 flex items-center gap-1.5">
                  <CheckCircle2 size={14} />
                  已命中 JD 核心技能（{result.matchedSkills.length}）
                </div>
                {result.matchedSkills.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {result.matchedSkills.map((item) => (
                      <span
                        key={item.skill}
                        title={item.evidence || item.skill}
                        className="px-2.5 py-0.5 rounded-full bg-surface border border-mint-200 text-[12px] font-medium text-mint-700"
                      >
                        ✓ {item.skill}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[12px] text-ink-3">暂未检测到与 JD 直接重合的技能关键词。</p>
                )}
              </div>

              <div className="rounded-2xl bg-coral-50/45 border border-coral-100 p-3.5 space-y-2">
                <div className="text-[12px] font-semibold text-coral-700 flex items-center gap-1.5">
                  <AlertTriangle size={14} />
                  简历尚未覆盖的 JD 盲区（{result.missingFromResume.length}）
                </div>
                {result.missingFromResume.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {result.missingFromResume.map((skill) => (
                      <span
                        key={skill}
                        className="px-2.5 py-0.5 rounded-full bg-surface border border-coral-200 text-[12px] font-medium text-coral-700"
                      >
                        ! {skill}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[12px] text-mint-700">JD 中提取的核心技能已在简历中覆盖。</p>
                )}
              </div>
            </div>
          )}

          {/* Unquantified claims */}
          {result.unquantifiedClaims.length > 0 && (
            <div className="rounded-2xl bg-butter-50/50 border border-butter-200 p-3.5 space-y-2">
              <div className="text-[12px] font-semibold text-butter-700">
                易被面试官连续追问的「未量化经历陈述」（{result.unquantifiedClaims.length} 处）
              </div>
              <ul className="space-y-1.5">
                {result.unquantifiedClaims.map((item, idx) => (
                  <li key={idx} className="rounded-xl bg-surface/90 border border-line px-3 py-2 text-[12px]">
                    <p className="font-medium text-ink">“{item.quote}”</p>
                    <p className="text-ink-3 mt-0.5">{item.hint}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Countdown preparation plan */}
          {result.countdownPlan.length > 0 && (
            <div className="space-y-2">
              <div className="text-[12px] font-semibold text-ink">
                面试前 {result.daysUntilInterview} 天冲刺备考路线
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {result.countdownPlan.map((step, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl bg-cream/65 border border-line p-3 space-y-1"
                  >
                    <div className="text-[12px] font-semibold text-coral-700">{step.window}</div>
                    <p className="text-[12px] text-ink-2 leading-relaxed">{step.focus}</p>
                    <div className="text-[11.5px] font-medium text-ink-3 pt-0.5">→ {step.action}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
