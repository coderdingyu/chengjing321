import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  CheckCircle2,
  FileCheck2,
  MessageSquareWarning,
  Scale,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { api } from "../api";
import { Button, Card, EmptyState, Eyebrow, Skeleton, Tag, cx } from "../ui/core";
import { useToast } from "../ui/overlays";
import { formatDate, usePageTitle } from "./shared";

type Calibration = {
  version: string;
  scale: { score: number; anchor: string }[];
  levels: Record<string, string>;
  rules: string[];
  six?: { version: string; labels: string[]; instructions: string };
  delivery?: {
    version: string;
    title: string;
    scale: { score: number; label: string; delta: string; anchor: string }[];
    rules: string[];
  };
};

type DisputeRecord = {
  id: string;
  subjectId: string;
  attemptId: string;
  kind: "PRACTICE" | "SIMULATION" | "IMMERSIVE";
  reason: string;
  question?: string;
  answer?: string;
  status: string;
  message?: string;
  originalFeedback?: { score?: number | null; summary?: string };
  reevaluation?: { score?: number | null; summary?: string };
  reevaluatedAt?: string;
  createdAt?: string;
  updatedAt?: string;
};

const scoreStyle: Record<number, { badge: string; label: string }> = {
  0: { badge: "bg-cream-200 text-ink-2", label: "存在明确错误" },
  1: { badge: "bg-coral-50 text-coral-700", label: "仅有泛泛结论" },
  2: { badge: "bg-butter-50 text-butter-700", label: "有经历但缺边界" },
  3: { badge: "bg-sky-50 text-sky-700", label: "职责与证据清晰" },
  4: { badge: "bg-mint-50 text-mint-700", label: "取舍与验证闭环扎实" },
};

function disputeTargetUrl(item: DisputeRecord): string {
  if (item.kind === "IMMERSIVE") return `/immersive/${item.subjectId}`;
  if (item.kind === "SIMULATION") return `/simulation/${item.subjectId}`;
  return `/review/${item.subjectId}`;
}

export function CalibrationPage() {
  usePageTitle("评分标准");
  const toast = useToast();
  const [data, setData] = useState<Calibration | null>(null);
  const [disputes, setDisputes] = useState<DisputeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [reevalBusyId, setReevalBusyId] = useState("");
  const [error, setError] = useState("");

  async function triggerReevaluate(id: string) {
    setReevalBusyId(id);
    try {
      const updated = await api<DisputeRecord>(`/coach/calibration/disputes/${id}/reevaluate`, {
        method: "POST",
      });
      setDisputes((prev) => prev.map((item) => (item.id === id ? updated : item)));
      toast.push("已完成带异议说明的 AI 二次证据复核，原评分与复核结论已并列保留。");
    } catch (problem) {
      toast.push((problem as Error).message, "error");
    } finally {
      setReevalBusyId("");
    }
  }

  useEffect(() => {
    Promise.all([
      api<Calibration>("/coach/calibration"),
      api<DisputeRecord[]>("/coach/calibration/disputes").catch(() => []),
    ])
      .then(([rubricRes, disputeRes]) => {
        setData(rubricRes);
        setDisputes(disputeRes);
      })
      .catch((problem) => setError((problem as Error).message))
      .finally(() => setLoading(false));
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <Skeleton width={260} height={36} />
        <Skeleton className="!rounded-xl4" height={200} />
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <Skeleton className="!rounded-xl3" height={140} />
          <Skeleton className="!rounded-xl3" height={140} />
          <Skeleton className="!rounded-xl3" height={140} />
          <Skeleton className="!rounded-xl3" height={140} />
          <Skeleton className="!rounded-xl3" height={140} />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <Eyebrow>TRANSPARENT & EVIDENCE-ANCHORED RUBRIC</Eyebrow>
          <h1 className="mt-2 text-[28px] sm:text-[32px] font-semibold tracking-tight text-ink">
            评分标准与校准透明说明
          </h1>
          <p className="mt-1.5 text-[14.5px] text-ink-2 max-w-[640px] leading-relaxed">
            每一个非空得分都必须引用你回答中的逐字原话（EvidenceRef）；本题未涉及的维度显示「未覆盖（—）」，绝不等同于 0 分。
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Tag tone="coral">{data?.version || "coach-content-v3.0"}</Tag>
          {data?.six?.version && <Tag tone="mint">{data.six.version}</Tag>}
        </div>
      </header>

      {error && <p className="os-inline-error">{error}</p>}

      {/* Six-Dimension & Four-Dimension Dual Rubric Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {data?.six && (
          <Card tone="warm" className="lg:col-span-7 !rounded-xl4 !p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Tag tone="coral">三轮沉浸面试量表</Tag>
                <h2 className="mt-2.5 text-[20px] font-semibold text-ink">
                  六维能力评估模型（{data.six.version}）
                </h2>
                <p className="mt-1 text-[13px] text-ink-2">
                  适用于一面基础、二面取舍、三面动机成长的多轮综合证据评估
                </p>
              </div>
              <Scale size={22} className="text-coral-600 shrink-0" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {data.six.labels.map((label, index) => (
                <div
                  key={label}
                  className="rounded-2xl bg-surface/90 border border-line px-3.5 py-2.5 flex items-center gap-2.5 shadow-soft"
                >
                  <span className="num w-6 h-6 rounded-lg bg-coral-50 text-coral-700 text-[11.5px] font-semibold grid place-items-center shrink-0">
                    0{index + 1}
                  </span>
                  <span className="text-[13.5px] font-semibold text-ink">{label}</span>
                </div>
              ))}
            </div>

            <details className="rounded-2xl bg-surface/85 border border-line px-4 py-3 text-[13px]">
              <summary className="cursor-pointer font-semibold text-ink-2 select-none">
                查看六维评分校验执行细则
              </summary>
              <p className="mt-2.5 text-ink-2 leading-relaxed whitespace-pre-wrap">
                {data.six.instructions}
              </p>
            </details>
          </Card>
        )}

        <Card className={cx(data?.six ? "lg:col-span-5" : "lg:col-span-12", "!p-6 flex flex-col justify-between space-y-4")}>
          <div>
            <Tag tone="sky">专项练习与模拟量表</Tag>
            <h2 className="mt-2.5 text-[20px] font-semibold text-ink">
              四维单题深挖锚点（{data?.version || "v3.0"}）
            </h2>
            <p className="mt-1 text-[13px] text-ink-2 leading-relaxed">
              单题训练与历史场次保留四维原话量表，两套量表独立版本化存储，不强行折算混淆。
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {[
                ["问题与目标", "交代业务背景、现场约束与明确目标"],
                ["个人行动", "区分「我主导落地」与团队常规工作"],
                ["分析与取舍", "解释为什么选 A 而放弃 B 及失效边界"],
                ["验证与反思", "给出压测、灰度或线上指标闭环与复盘"],
              ].map(([title, desc]) => (
                <div key={title} className="rounded-2xl bg-cream/70 border border-line p-3">
                  <strong className="block text-[13.5px] font-semibold text-ink">{title}</strong>
                  <span className="block mt-1 text-[11.5px] text-ink-3 leading-snug">{desc}</span>
                </div>
              ))}
            </div>
          </div>

          <p className="text-[12px] text-ink-3 flex items-center gap-1.5 pt-2 border-t border-line/70">
            <FileCheck2 size={14} className="text-sky-600 shrink-0" />
            <span>AI 二次复核（AI_SECOND_PASS）会自动拦截无原话支撑的虚高或偏颇打分。</span>
          </p>
        </Card>
      </div>

      {/* 0 - 4 Anchor Scale */}
      <section className="space-y-3.5">
        <div>
          <Eyebrow>0 — 4 ANCHOR SCALE</Eyebrow>
          <h2 className="mt-1 text-[20px] font-semibold text-ink">每一分对应的证据锚点</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
          {data?.scale.map((item) => {
            const meta = scoreStyle[item.score] || scoreStyle[2];
            return (
              <Card key={item.score} className="!p-5 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cx(
                        "num w-10 h-10 rounded-2xl grid place-items-center text-[18px] font-bold",
                        meta.badge,
                      )}
                    >
                      {item.score}
                    </span>
                    <span className="text-[11.5px] font-semibold text-ink-3">{meta.label}</span>
                  </div>
                  <p className="mt-3.5 text-[13px] text-ink-2 leading-relaxed">{item.anchor}</p>
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Paralinguistic Delivery & Interviewer Impression Rubric */}
      {data?.delivery && (
        <section className="space-y-3.5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <Eyebrow>DELIVERY & PSYCHOLOGICAL IMPRESSION · {data.delivery.version}</Eyebrow>
              <h2 className="mt-1 text-[20px] font-semibold text-ink">{data.delivery.title}</h2>
              <p className="mt-1 text-[13.5px] text-ink-2 max-w-[700px] leading-relaxed">
                还原真实面试中面试官对「支支吾吾 vs 流畅自信」的心理印象差异；与六维内容硬实力分严格分轨，每条加减分必须提供停顿秒数、填充词频次或个人基线对照证据。
              </p>
            </div>
            <Tag tone="coral">{data.delivery.version}</Tag>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            {data.delivery.scale.map((item) => (
              <Card key={item.score} className="!p-5 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="num w-9 h-9 rounded-2xl bg-coral-50 text-coral-700 grid place-items-center text-[17px] font-bold">
                      {item.score}
                    </span>
                    <Tag tone={item.score >= 4 ? "mint" : item.score === 3 ? "sky" : "coral"}>
                      心理分 {item.delta}
                    </Tag>
                  </div>
                  <div className="mt-2.5 text-[14px] font-semibold text-ink">{item.label}</div>
                  <p className="mt-1.5 text-[12.5px] text-ink-2 leading-relaxed">{item.anchor}</p>
                </div>
              </Card>
            ))}
          </div>

          <Card className="!p-5 bg-cream/55 border border-line">
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {data.delivery.rules.map((rule) => (
                <li key={rule} className="flex items-start gap-2 text-[12.5px] text-ink-2 leading-relaxed">
                  <CheckCircle2 size={15} className="text-mint-600 mt-0.5 shrink-0" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      {/* Level Expectations + Anti-Bias Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 space-y-3">
          <Eyebrow>SENIORITY EXPECTATIONS</Eyebrow>
          <h2 className="text-[19px] font-semibold text-ink">不同目标级别考察侧重</h2>
          <div className="space-y-3">
            {Object.entries(data?.levels || {}).map(([levelName, desc]) => (
              <Card key={levelName} className="!p-4 sm:!p-5 flex items-start gap-3.5">
                <Tag tone="butter" className="shrink-0 mt-0.5">
                  {levelName}
                </Tag>
                <p className="text-[13.5px] text-ink-2 leading-relaxed">{desc}</p>
              </Card>
            ))}
          </div>
        </div>

        <Card className="lg:col-span-6 !p-6 space-y-3.5">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-mint-50 text-mint-600 grid place-items-center">
              <ShieldCheck size={19} />
            </span>
            <div>
              <h2 className="text-[18px] font-semibold text-ink">公平与防偏见硬约束</h2>
              <p className="text-[12px] text-ink-3">写入服务端校验器的强制规则</p>
            </div>
          </div>

          <ul className="space-y-2.5 pt-1">
            {data?.rules.map((rule) => (
              <li
                key={rule}
                className="flex items-start gap-2.5 text-[13.5px] text-ink-2 leading-relaxed rounded-2xl bg-cream/60 px-3.5 py-2.5"
              >
                <CheckCircle2 size={16} className="text-mint-600 mt-0.5 shrink-0" />
                <span>{rule}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Historical Score Disputes */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <Eyebrow>SCORE DISPUTE LOG</Eyebrow>
            <h2 className="mt-1 text-[20px] font-semibold text-ink">
              我的评分异议记录（{disputes.length}）
            </h2>
            <p className="text-[13px] text-ink-3 mt-0.5">
              当你认为某次 AI 评估遗漏了关键上下文时，可在复盘页提交异议；系统会完整并存保留原评分与你的说明。
            </p>
          </div>
        </div>

        {disputes.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {disputes.map((d) => (
              <Card key={d.id} className="!p-5 flex flex-col justify-between gap-3.5">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Tag
                        tone={
                          d.kind === "IMMERSIVE"
                            ? "coral"
                            : d.kind === "SIMULATION"
                              ? "sky"
                              : "butter"
                        }
                        plain
                      >
                        {d.kind === "IMMERSIVE"
                          ? "沉浸面试"
                          : d.kind === "SIMULATION"
                            ? "完整模拟"
                            : "专项练习"}
                      </Tag>
                      <Tag tone={d.status === "REEVALUATED" ? "mint" : "butter"} plain>
                        {d.status === "REEVALUATED" ? "已完成二次复核" : "已存档 · 待复核"}
                      </Tag>
                    </div>
                    <span className="text-[11.5px] text-ink-3">
                      {formatDate(d.createdAt || d.updatedAt, true)}
                    </span>
                  </div>

                  {d.question && (
                    <h3 className="text-[14.5px] font-semibold text-ink leading-snug line-clamp-2">
                      题目：{d.question}
                    </h3>
                  )}

                  <div className="rounded-2xl bg-coral-50/70 border border-coral-100 p-3 text-[13px] text-ink-2 leading-relaxed">
                    <span className="font-semibold text-coral-700">我的异议理由：</span>
                    {d.reason}
                  </div>

                  {d.reevaluation && (
                    <div className="rounded-2xl bg-mint-50/65 border border-mint-200 p-3 text-[12.5px] text-ink-2 leading-relaxed space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-mint-700">AI 二次证据复核结论</span>
                        <span className="num text-[12px] font-semibold text-ink">
                          原分 {d.originalFeedback?.score ?? "—"} → 复核{" "}
                          {d.reevaluation.score ?? "—"}
                        </span>
                      </div>
                      {d.reevaluation.summary && <p>{d.reevaluation.summary}</p>}
                    </div>
                  )}

                  {d.message && <p className="text-[12px] text-ink-3">{d.message}</p>}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-line/70">
                  <Button
                    size="sm"
                    variant={d.status === "REEVALUATED" ? "ghost" : "soft"}
                    icon={<Sparkles size={13} />}
                    loading={reevalBusyId === d.id}
                    disabled={!!reevalBusyId}
                    onClick={() => void triggerReevaluate(d.id)}
                  >
                    {d.status === "REEVALUATED" ? "再次复核" : "触发 AI 二次复核"}
                  </Button>
                  <Link
                    to={disputeTargetUrl(d)}
                    className="text-[12.5px] font-semibold text-coral-600 hover:underline inline-flex items-center gap-1"
                  >
                    回看该场复盘 <ArrowUpRight size={13} />
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <Card>
            <EmptyState
              mark={<MessageSquareWarning size={22} />}
              title="暂无评分异议记录"
            >
              在专项复盘、完整模拟或沉浸面试报告中，每道题均可随时提交「评分异议」，你的判断与原始证据将一同永久保留。
            </EmptyState>
          </Card>
        )}
      </section>
    </div>
  );
}
