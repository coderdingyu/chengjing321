import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Compass,
  FileText,
  Flame,
  Layers,
  MapPin,
  Plus,
  Quote,
  Sparkles,
  Target,
  Upload,
} from "lucide-react";
import { api } from "../api";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Field,
  Input,
  Select,
  Skeleton,
  Tag,
  Textarea,
  type TagTone,
  cx,
} from "../ui/core";
import { Reveal } from "../ui/motion";
import { useToast } from "../ui/overlays";
import { GapAnalysisCard } from "../coach/GapAnalysisCard";
import { statusNames, type Node as PlanNode, type Plan } from "../coach/types";
import { formatDate, post, useDashboard, usePageTitle } from "./shared";

const EXAMPLE_RESUME =
  "我在校园二手交易平台项目中负责后端商品查询接口。最初商品列表使用多表关联查询，高峰时响应较慢。我通过慢查询日志定位到排序字段缺少索引，增加联合索引并调整分页方式。在相同测试数据下，接口 P95 从 860ms 下降到 240ms。缓存方案由另一位同学实现，我负责接口联调和压测记录。项目中一次数据库迁移导致分页结果重复，我补充了唯一排序键和回归测试。";

const ROLE_PRESETS = ["后端工程师 · 中级", "前端工程师", "Java 开发工程师", "产品经理", "数据分析师"];

type NodeBucket = "done" | "active" | "todo";

function getNodeBucket(status: string): NodeBucket {
  if (["INDEPENDENT", "TRANSFERRED", "RECALLED"].includes(status)) return "done";
  if (["NEEDS_WORK", "PRACTICED", "ASSISTED"].includes(status)) return "active";
  return "todo";
}

function getBucketTone(bucket: NodeBucket): TagTone {
  if (bucket === "done") return "mint";
  if (bucket === "active") return "coral";
  return "butter";
}

export function MapPage() {
  usePageTitle("简历深挖地图");
  const { data, error, reload } = useDashboard();
  const [activeId, setActiveId] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [filter, setFilter] = useState<"all" | NodeBucket>("all");
  const [creating, setCreating] = useState(false);
  const [text, setText] = useState("");
  const [target, setTarget] = useState("后端工程师 · 中级");
  const [jd, setJd] = useState("");
  const [resumeId, setResumeId] = useState("");
  const [resumes, setResumes] = useState<{ id: string; filename: string; rawText: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    api<typeof resumes>("/resumes")
      .then(setResumes)
      .catch(() => setResumes([]));
  }, []);

  const plan = useMemo(
    () => data?.plans.find((item) => item.id === activeId) || data?.plans[0],
    [activeId, data],
  );

  const counts = useMemo(() => {
    const nodes = plan?.nodes || [];
    let done = 0;
    let active = 0;
    let todo = 0;
    for (const n of nodes) {
      const b = getNodeBucket(n.status);
      if (b === "done") done++;
      else if (b === "active") active++;
      else todo++;
    }
    return { total: nodes.length, done, active, todo };
  }, [plan]);

  const visibleNodes = useMemo(() => {
    const nodes = plan?.nodes || [];
    if (filter === "all") return nodes;
    return nodes.filter((n) => getNodeBucket(n.status) === filter);
  }, [plan, filter]);

  const selected: PlanNode | undefined = useMemo(
    () =>
      plan?.nodes.find((node) => node.id === selectedId) ||
      visibleNodes[0] ||
      plan?.nodes[0],
    [plan, selectedId, visibleNodes],
  );

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const created = await post<Plan>("/coach/plans", {
        resumeId: resumeId || null,
        resumeText: text,
        target,
        jd,
      });
      setActiveId(created.id);
      setSelectedId("");
      setFilter("all");
      setCreating(false);
      await reload();
    } catch (problem) {
      setMessage((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function upload(file?: File) {
    if (!file) return;
    setUploading(true);
    setMessage("");
    try {
      const form = new FormData();
      form.append("file", file);
      const resume = await api<(typeof resumes)[number]>("/resumes", {
        method: "POST",
        body: form,
      });
      setResumes((current) => [resume, ...current]);
      setResumeId(resume.id);
      setText(resume.rawText);
    } catch (problem) {
      setMessage((problem as Error).message);
    } finally {
      setUploading(false);
    }
  }

  if (!data) {
    return (
      <div className="max-w-[1120px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {error ? (
          <Card className="border-coral-300 bg-coral-50/50 text-coral-700">{error}</Card>
        ) : (
          <>
            <Skeleton height={88} className="rounded-xl3" />
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <Skeleton height={380} className="lg:col-span-8 rounded-xl4" />
              <Skeleton height={380} className="lg:col-span-4 rounded-xl4" />
            </div>
          </>
        )}
      </div>
    );
  }

  const step1Done = text.trim().length >= 20;
  const step2Done = target.trim().length >= 2;

  return (
    <div className="max-w-[1120px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 space-y-6">
      {/* Header */}
      <header className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-coral-50 border border-coral-100 text-coral-700 text-xs font-semibold">
            <Compass size={14} />
            简历深挖地图 · 原文证据锚定
          </div>
          <h1 className="mt-3 text-[26px] sm:text-[32px] font-semibold tracking-tight text-ink leading-tight">
            让每一段真实经历，都经得起追问
          </h1>
          <p className="mt-2 text-[15px] text-ink-2 max-w-[640px] leading-relaxed">
            把简历拆成可逐个击破的能力节点。每个节点都锚定你写下的原话，练完即见掌握状态。
          </p>
        </div>
        {plan && (
          <div className="flex items-center gap-2.5 shrink-0">
            <Button
              variant={creating ? "outline" : "primary"}
              icon={creating ? undefined : <Plus size={16} />}
              onClick={() => setCreating((value) => !value)}
            >
              {creating ? "返回当前地图" : "新建深挖目标"}
            </Button>
          </div>
        )}
      </header>

      {(error || message) && (
        <div
          role="alert"
          className="rounded-xl2 border border-coral-200 bg-coral-50 px-4 py-3 text-[13.5px] text-coral-700 font-medium"
        >
          {error || message}
        </div>
      )}

      {creating || !plan ? (
        <Reveal>
          <form onSubmit={create} className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Step-by-step Onboarding Guide Card */}
            <div
              className="lg:col-span-5 rounded-xl4 border border-coral-100 p-6 sm:p-7 shadow-soft space-y-6"
              style={{ background: "var(--hero-gradient)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <Tag tone="coral">3 步生成专属地图</Tag>
                <span className="text-xs text-ink-3 font-medium">约 2 分钟</span>
              </div>
              <div>
                <h2 className="text-[22px] font-semibold tracking-tight text-ink leading-snug">
                  从你亲手做过的一件事开始
                </h2>
                <p className="mt-2 text-[14px] text-ink-2 leading-relaxed">
                  上传简历或直接粘贴项目、实习、课程设计经历。不需要措辞完美，先把真实背景与你的动作放进来。
                </p>
              </div>

              <ol className="space-y-3">
                {[
                  {
                    no: "1",
                    done: step1Done,
                    title: "上传 PDF / DOCX 简历或粘贴经历",
                    desc: "自动提取文本，保留你的每一句原始表述",
                  },
                  {
                    no: "2",
                    done: step2Done,
                    title: "填写目标岗位与可选 JD",
                    desc: "结合岗位核心要求，定位面试官高频追问点",
                  },
                  {
                    no: "3",
                    done: false,
                    title: "生成圆角能力节点矩阵",
                    desc: "清晰区分已讲清 / 进行中 / 待练，一键开练",
                  },
                ].map((step) => (
                  <li
                    key={step.no}
                    className="flex items-start gap-3.5 rounded-2xl bg-surface/85 border border-line p-3.5 shadow-soft"
                  >
                    <span
                      className={cx(
                        "num w-7 h-7 rounded-full grid place-items-center text-xs font-semibold shrink-0 mt-0.5 transition-colors",
                        step.done
                          ? "bg-mint-500 text-white"
                          : "bg-coral-50 text-coral-700 border border-coral-200",
                      )}
                    >
                      {step.done ? "✓" : step.no}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-ink">{step.title}</div>
                      <div className="text-[12.5px] text-ink-3 mt-0.5 leading-relaxed">
                        {step.desc}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-line/70">
                <button
                  type="button"
                  onClick={() => {
                    setText(EXAMPLE_RESUME);
                    setTarget("后端工程师 · 中级");
                    setResumeId("");
                  }}
                  className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-coral-600 hover:text-coral-700 transition-colors"
                >
                  <Sparkles size={14} />
                  一键填入示例经历体验
                  <ArrowUpRight size={14} />
                </button>
                <span className="text-[11.5px] text-ink-3">支持离线生成框架</span>
              </div>
            </div>

            {/* Form Card */}
            <Card className="lg:col-span-7 rounded-xl4 space-y-5">
              {/* Step 1: Upload or select resume */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-ink flex items-center gap-2">
                    <span className="num w-5 h-5 rounded-full bg-coral-500 text-white text-[11px] grid place-items-center">
                      1
                    </span>
                    导入简历或填写经历
                  </span>
                  <span className="text-[12px] text-ink-3">支持 .pdf / .docx / .txt</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="group relative flex items-center gap-3 rounded-2xl border border-dashed border-coral-300 bg-coral-50/45 hover:bg-coral-50 px-4 py-3.5 cursor-pointer transition-colors">
                    <span className="w-9 h-9 rounded-xl bg-surface border border-coral-100 text-coral-600 grid place-items-center shrink-0 shadow-soft">
                      <Upload size={17} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13.5px] font-semibold text-ink truncate">
                        {uploading ? "正在解析简历文件…" : "上传 PDF / Word 简历"}
                      </span>
                      <span className="block text-[11.5px] text-ink-3 truncate">
                        自动提取经历文本，可继续编辑
                      </span>
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.docx,.txt"
                      disabled={busy || uploading}
                      className="sr-only"
                      onChange={(event) => void upload(event.target.files?.[0])}
                    />
                  </label>

                  <Field label="或选用已上传简历" hint={resumes.length ? `${resumes.length} 份` : "选填"}>
                    <Select
                      value={resumeId}
                      onChange={(event) => {
                        setResumeId(event.target.value);
                        const found = resumes.find((item) => item.id === event.target.value);
                        if (found) setText(found.rawText);
                      }}
                    >
                      <option value="">直接粘贴或手动输入</option>
                      {resumes.map((resume) => (
                        <option key={resume.id} value={resume.id}>
                          {resume.filename}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <Field label="真实经历内容" hint={`${text.length} / 20000 字`}>
                  <Textarea
                    rows={7}
                    value={text}
                    onChange={(event) => {
                      setText(event.target.value);
                      setResumeId("");
                    }}
                    required
                    minLength={20}
                    maxLength={20000}
                    placeholder="粘贴简历片段或直接写下：项目背景与规模是什么？你本人负责哪一块？做过什么技术/方案取舍？最终可量化的结果是什么？"
                  />
                </Field>
              </div>

              {/* Step 2: Target Role + JD */}
              <div className="pt-2 border-t border-line space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-ink flex items-center gap-2">
                    <span className="num w-5 h-5 rounded-full bg-sky-500 text-white text-[11px] grid place-items-center">
                      2
                    </span>
                    目标岗位与职位要求（JD）
                  </span>
                </div>

                <Field label="目标岗位" hint="必填">
                  <Input
                    value={target}
                    onChange={(event) => setTarget(event.target.value)}
                    required
                    minLength={2}
                    maxLength={120}
                    placeholder="例如：后端工程师 · 中级、产品经理、数据分析师"
                  />
                </Field>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[12px] text-ink-3 mr-1">常用岗位：</span>
                  {ROLE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setTarget(preset)}
                      className={cx(
                        "h-7 px-2.5 rounded-full text-[12px] font-medium border transition-colors",
                        target === preset
                          ? "bg-coral-50 border-coral-300 text-coral-700"
                          : "bg-cream-100/70 border-line text-ink-2 hover:text-ink",
                      )}
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                <Field label="目标岗位 JD（选填）" hint={`${jd.length} / 6000 字`}>
                  <Textarea
                    rows={3}
                    value={jd}
                    maxLength={6000}
                    onChange={(event) => setJd(event.target.value)}
                    placeholder="粘贴招聘 JD 中的岗位职责与任职要求，生成的追问节点会更贴合实际考察重点…"
                  />
                </Field>

                {(text.trim().length >= 20 || jd.trim().length >= 12) && (
                  <GapAnalysisCard
                    compact
                    resumeId={resumeId}
                    resumeText={text}
                    jd={jd}
                    targetRole={target}
                  />
                )}
              </div>

              <div className="pt-2 space-y-3">
                <p className="text-[12px] text-ink-3 leading-relaxed">
                  提示：请省略手机号、身份证号或涉密商业数据。系统只基于你提供的文本生成追问节点，绝不替你编造经历。
                </p>
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  block
                  loading={busy || uploading}
                  disabled={text.trim().length < 20 || target.trim().length < 2}
                  iconRight={<ArrowRight size={17} />}
                >
                  {busy ? "正在拆解你的深挖节点…" : "生成我的深挖地图"}
                </Button>
              </div>
            </Card>
          </form>
        </Reveal>
      ) : (
        <>
          {/* Plan Switcher & Progress Overview Card */}
          <Card className="rounded-xl4 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-2xl bg-coral-50 border border-coral-100 text-coral-600 grid place-items-center shrink-0">
                  <Target size={20} />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[12px] text-ink-3 font-medium">当前训练目标</span>
                    <Tag tone={plan.source === "MODEL" ? "coral" : "sky"}>
                      {plan.source === "MODEL" ? "AI 个性化深挖" : "结构化深挖框架"}
                    </Tag>
                  </div>
                  <div className="mt-1 min-w-[220px]">
                    <Select
                      aria-label="切换深挖地图"
                      value={plan.id}
                      onChange={(event) => {
                        setActiveId(event.target.value);
                        setSelectedId("");
                      }}
                    >
                      {data.plans.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.target} · 创建于 {formatDate(item.createdAt)}（{item.nodes.length} 节点）
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
              </div>

              {/* Three warm status pills */}
              <div className="grid grid-cols-3 gap-2.5 sm:gap-3 shrink-0">
                <div className="rounded-2xl bg-mint-50 border border-mint-100 px-3.5 py-2.5">
                  <div className="text-[11.5px] font-medium text-mint-700 flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-mint-500" />
                    已讲清
                  </div>
                  <div className="num text-[20px] font-semibold text-ink leading-tight mt-0.5">
                    {counts.done}
                    <span className="text-[12px] text-ink-3 font-normal ml-0.5">/{counts.total}</span>
                  </div>
                </div>
                <div className="rounded-2xl bg-coral-50 border border-coral-100 px-3.5 py-2.5">
                  <div className="text-[11.5px] font-medium text-coral-700 flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-coral-500" />
                    进行中
                  </div>
                  <div className="num text-[20px] font-semibold text-ink leading-tight mt-0.5">
                    {counts.active}
                  </div>
                </div>
                <div className="rounded-2xl bg-butter-50 border border-butter-100 px-3.5 py-2.5">
                  <div className="text-[11.5px] font-medium text-butter-700 flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-butter-400" />
                    待练习
                  </div>
                  <div className="num text-[20px] font-semibold text-ink leading-tight mt-0.5">
                    {counts.todo}
                  </div>
                </div>
              </div>
            </div>

            {/* Segmented progress bar + filter chips */}
            <div className="pt-3 border-t border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="按节点状态筛选">
                <Chip active={filter === "all"} onClick={() => setFilter("all")}>
                  全部节点 ({counts.total})
                </Chip>
                <Chip active={filter === "done"} onClick={() => setFilter("done")}>
                  已完成 · 薄荷绿 ({counts.done})
                </Chip>
                <Chip active={filter === "active"} onClick={() => setFilter("active")}>
                  进行中 · 珊瑚色 ({counts.active})
                </Chip>
                <Chip active={filter === "todo"} onClick={() => setFilter("todo")}>
                  待练 · 奶油黄 ({counts.todo})
                </Chip>
              </div>
              <div className="flex items-center gap-2.5 min-w-[180px]">
                <div className="flex-1 h-2 rounded-full bg-cream-100 overflow-hidden flex">
                  <div
                    className="h-full bg-mint-500 transition-all duration-300"
                    style={{ width: `${(counts.done / Math.max(counts.total, 1)) * 100}%` }}
                  />
                  <div
                    className="h-full bg-coral-500 transition-all duration-300"
                    style={{ width: `${(counts.active / Math.max(counts.total, 1)) * 100}%` }}
                  />
                  <div
                    className="h-full bg-butter-400 transition-all duration-300"
                    style={{ width: `${(counts.todo / Math.max(counts.total, 1)) * 100}%` }}
                  />
                </div>
                <span className="num text-[12px] text-ink-3 font-medium shrink-0">
                  {Math.round(((counts.done + counts.active) / Math.max(counts.total, 1)) * 100)}% 已触达
                </span>
              </div>
            </div>
          </Card>

          {/* Resume x JD Gap Analysis & Countdown Prep */}
          <GapAnalysisCard
            initialData={plan.gapAnalysis}
            resumeText={plan.resumeText}
            jd={plan.jd}
            targetRole={plan.target}
          />

          {/* Matrix + Detail Inspector */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Warm Rounded Node Matrix */}
            <section className="lg:col-span-7 xl:col-span-8 space-y-3" aria-label="能力节点矩阵">
              {visibleNodes.length === 0 ? (
                <EmptyState
                  title="该分类下暂无节点"
                  action={<Button onClick={() => setFilter("all")}>查看全部节点</Button>}
                >
                  切换筛选条件查看其他状态的能力节点。
                </EmptyState>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {visibleNodes.map((node) => {
                    const index = plan.nodes.findIndex((n) => n.id === node.id);
                    const bucket = getNodeBucket(node.status);
                    const isSelected = selected?.id === node.id;

                    const cardColor =
                      bucket === "done"
                        ? "bg-mint-50/55 border-mint-200 hover:border-mint-400"
                        : bucket === "active"
                          ? "bg-coral-50/55 border-coral-200 hover:border-coral-400"
                          : "bg-butter-50/60 border-butter-200 hover:border-butter-400";

                    const badgeColor =
                      bucket === "done"
                        ? "bg-mint-500 text-white"
                        : bucket === "active"
                          ? "bg-coral-500 text-white"
                          : "bg-butter-400 text-ink";

                    return (
                      <motion.div
                        key={node.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: Math.min(index * 0.035, 0.28), duration: 0.32 }}
                        onClick={() => setSelectedId(node.id)}
                        role="button"
                        tabIndex={0}
                        aria-pressed={isSelected}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedId(node.id);
                          }
                        }}
                        className={cx(
                          "group relative rounded-xl3 border p-5 text-left cursor-pointer transition-all duration-200 flex flex-col justify-between min-h-[178px]",
                          cardColor,
                          isSelected
                            ? "ring-2 ring-coral-500 shadow-lift -translate-y-0.5 bg-surface"
                            : "shadow-soft hover:-translate-y-0.5 hover:shadow-lift",
                        )}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={cx(
                                "num w-7 h-7 rounded-xl grid place-items-center text-[12px] font-semibold shrink-0",
                                badgeColor,
                              )}
                            >
                              {bucket === "done" ? (
                                <CheckCircle2 size={15} />
                              ) : bucket === "active" ? (
                                <Flame size={14} />
                              ) : (
                                String(index + 1).padStart(2, "0")
                              )}
                            </span>
                            <Tag tone={getBucketTone(bucket)}>
                              {statusNames[node.status] || node.status}
                            </Tag>
                          </div>

                          <h3 className="mt-3.5 text-[16px] font-semibold text-ink leading-snug line-clamp-1">
                            {node.label}
                          </h3>
                          <p className="mt-1.5 text-[13px] text-ink-2 leading-relaxed line-clamp-2">
                            {node.focus}
                          </p>
                        </div>

                        <div className="mt-4 pt-3 border-t border-line/70 flex items-center justify-between gap-2">
                          <span className="text-[12px] text-ink-3 num">
                            {node.practiceCount ? `已练 ${node.practiceCount} 次` : "尚未开练"}
                          </span>
                          <QuickStartLink planId={plan.id} nodeId={node.id} />
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Right Detail Inspector */}
            <AnimatePresence mode="wait">
              {selected && (
                <motion.aside
                  key={selected.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.24 }}
                  className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-6"
                >
                  <Card className="rounded-xl4 shadow-lift space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-coral-600">
                        <MapPin size={14} />
                        节点详情与追问预览
                      </span>
                      <Tag tone={getBucketTone(getNodeBucket(selected.status))}>
                        {statusNames[selected.status] || selected.status}
                      </Tag>
                    </div>

                    <div>
                      <h2 className="text-[20px] font-semibold tracking-tight text-ink leading-snug">
                        {selected.label}
                      </h2>
                      <p className="mt-1.5 text-[13.5px] text-ink-2 leading-relaxed">
                        {selected.focus}
                      </p>
                    </div>

                    <div className="rounded-2xl bg-cream-100/80 border border-line p-4 space-y-1.5">
                      <div className="text-[11.5px] font-semibold text-ink-3 flex items-center gap-1.5">
                        <FileText size={13} className="text-coral-500" />
                        锚定你的经历原文
                      </div>
                      <blockquote className="text-[13.5px] text-ink leading-relaxed">
                        “{selected.sourceQuote || "来自你的简历描述"}”
                      </blockquote>
                    </div>

                    <div className="rounded-2xl bg-coral-50/60 border border-coral-100 p-4 space-y-1.5">
                      <div className="text-[11.5px] font-semibold text-coral-700 flex items-center gap-1.5">
                        <Quote size={13} />
                        面试官切入问题
                      </div>
                      <p className="text-[14px] font-medium text-ink leading-relaxed">
                        {selected.question}
                      </p>
                    </div>

                    {selected.lastFeedback && (
                      <div className="rounded-2xl bg-mint-50/55 border border-mint-100 px-3.5 py-3 text-[12.5px] text-ink-2 leading-relaxed">
                        <strong className="text-mint-700 font-semibold">上次训练反馈：</strong>
                        {selected.lastFeedback}
                      </div>
                    )}

                    <div className="pt-1 space-y-2.5">
                      <StartNodeButton planId={plan.id} nodeId={selected.id} />
                      {selected.lastPracticeId && (
                        <Link
                          to={`/review/${selected.lastPracticeId}`}
                          className="flex items-center justify-center gap-1.5 h-10 rounded-full border border-line hover:border-line-strong bg-surface text-[13px] font-medium text-ink-2 hover:text-ink transition-colors"
                        >
                          查看上次证据复盘
                          <ArrowUpRight size={14} />
                        </Link>
                      )}
                    </div>

                    <p className="text-[11.5px] text-ink-3 leading-relaxed">
                      <Layers size={12} className="inline mr-1 -mt-0.5" />
                      节点掌握度基于你最近的无提示独立作答更新；真实经历不足时可坦诚说明边界。
                    </p>
                  </Card>
                </motion.aside>
              )}
            </AnimatePresence>
          </div>
        </>
      )}
    </div>
  );
}

function QuickStartLink({ planId, nodeId }: { planId: string; nodeId: string }) {
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async (event) => {
        event.stopPropagation();
        setBusy(true);
        try {
          const practice = await post<{ id: string }>("/coach/practices", { planId, nodeId });
          navigate(`/practice/${practice.id}`);
        } catch (problem) {
          toast.push((problem as Error).message || "启动专项练习失败，请重试", "error");
        } finally {
          setBusy(false);
        }
      }}
      className="inline-flex items-center gap-1 h-7 px-3 rounded-full bg-surface/90 hover:bg-coral-500 hover:text-white border border-line text-[12px] font-semibold text-ink-2 transition-colors"
    >
      {busy ? "进入中…" : "一键开练"}
      <ArrowRight size={12} />
    </button>
  );
}

function StartNodeButton({ planId, nodeId }: { planId: string; nodeId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  return (
    <div className="space-y-2">
      <Button
        variant="primary"
        size="lg"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const practice = await post<{ id: string }>("/coach/practices", { planId, nodeId });
            navigate(`/practice/${practice.id}`);
          } catch (problem) {
            setError((problem as Error).message);
          } finally {
            setBusy(false);
          }
        }}
        iconRight={<ArrowRight size={16} />}
        block
      >
        练习这个节点
      </Button>
      {error && <p className="text-[12.5px] text-coral-600 font-medium">{error}</p>}
    </div>
  );
}
