import { FormEvent, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BookMarked,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileText,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../api";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Field,
  Input,
  Skeleton,
  Tag,
  Textarea,
  cx,
} from "../ui/core";
import { Reveal } from "../ui/motion";
import { useToast } from "../ui/overlays";
import type { Outline, Story } from "../coach/types";
import { formatDate, post, useDashboard, usePageTitle } from "./shared";

type OutlineKey = "30秒" | "2分钟" | "5分钟";

const OUTLINE_TABS: { key: OutlineKey; title: string; sub: string }[] = [
  { key: "30秒", title: "30 秒电梯演讲", sub: "结论先行 · 抓人眼球" },
  { key: "2分钟", title: "2 分钟标准回答", sub: "STAR 骨架 · 证据闭环" },
  { key: "5分钟", title: "5 分钟深度展开", sub: "方案对比 · 复盘反思" },
];

function isFictionalStory(story: Story): boolean {
  return Boolean(story.fictional || ["SCENARIO", "TRANSFER", "CASE"].includes(story.sourceMode));
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fallback below */
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    document.body.removeChild(area);
    return true;
  } catch {
    return false;
  }
}

export function Stories() {
  usePageTitle("经历素材库");
  const { data, error, reload } = useDashboard();
  const [selected, setSelected] = useState("");
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<"all" | "real" | "fictional" | "unconfirmed">(
    "all",
  );
  const [creating, setCreating] = useState(false);

  const stories = data?.stories || [];

  const stats = useMemo(() => {
    let real = 0;
    let fictional = 0;
    let unconfirmed = 0;
    for (const s of stories) {
      if (isFictionalStory(s)) fictional++;
      else real++;
      if (!s.confirmed) unconfirmed++;
    }
    return { total: stories.length, real, fictional, unconfirmed };
  }, [stories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stories.filter((story) => {
      if (sourceFilter === "real" && isFictionalStory(story)) return false;
      if (sourceFilter === "fictional" && !isFictionalStory(story)) return false;
      if (sourceFilter === "unconfirmed" && story.confirmed) return false;
      if (!q) return true;
      return `${story.title} ${story.content} ${story.sourceQuestion || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [stories, search, sourceFilter]);

  const story = filtered.find((item) => item.id === selected) || filtered[0];

  return (
    <div className="max-w-[1120px] mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 space-y-6">
      {/* Header */}
      <header className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-butter-50 border border-butter-100 text-butter-700 text-xs font-semibold">
            <BookMarked size={14} />
            个人经历素材库 · 真实经历与假设情境严格区分
          </div>
          <h1 className="mt-3 text-[26px] sm:text-[32px] font-semibold tracking-tight text-ink leading-tight">
            把练过的回答，沉淀成随时能讲的故事
          </h1>
          <p className="mt-2 text-[15px] text-ink-2 max-w-[640px] leading-relaxed">
            先核对真实贡献与量化事实，再按 30 秒、2 分钟、5 分钟三种场合一键生成表达提纲。
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <Button
            variant={creating ? "outline" : "primary"}
            icon={creating ? undefined : <Plus size={16} />}
            onClick={() => setCreating((value) => !value)}
          >
            {creating ? "收起新建面板" : "新增经历素材"}
          </Button>
        </div>
      </header>

      {error && (
        <Card className="border-coral-200 bg-coral-50/50 text-coral-700 text-sm">{error}</Card>
      )}

      {creating && (
        <ManualStoryCard
          onSaved={async (created) => {
            await reload();
            setSelected(created.id);
            setSourceFilter("all");
            setCreating(false);
          }}
          onCancel={() => setCreating(false)}
        />
      )}

      {/* Search & Source Filter Bar */}
      {!!stories.length && (
        <Card className="rounded-xl3 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-[440px]">
              <Search
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none"
              />
              <input
                type="search"
                aria-label="搜索经历素材"
                placeholder="搜索素材标题、关键动作、量化指标…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="w-full h-10 pl-10 pr-9 rounded-full bg-cream-100/70 border border-line focus:bg-surface focus:border-coral-400 focus:outline-none text-[13.5px] text-ink placeholder:text-ink-3 transition-colors"
              />
              {search && (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full grid place-items-center text-ink-3 hover:text-ink"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <span className="text-[12.5px] text-ink-3 num">
              共 <strong className="text-ink font-semibold">{filtered.length}</strong> /{" "}
              {stories.length} 条素材
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="按来源筛选">
            <Chip active={sourceFilter === "all"} onClick={() => setSourceFilter("all")}>
              全部素材 ({stats.total})
            </Chip>
            <Chip active={sourceFilter === "real"} onClick={() => setSourceFilter("real")}>
              真实经历 ({stats.real})
            </Chip>
            <Chip
              active={sourceFilter === "fictional"}
              onClick={() => setSourceFilter("fictional")}
            >
              假设情境演练 ({stats.fictional})
            </Chip>
            <Chip
              active={sourceFilter === "unconfirmed"}
              onClick={() => setSourceFilter("unconfirmed")}
            >
              待核对事实 ({stats.unconfirmed})
            </Chip>
          </div>
        </Card>
      )}

      {/* Main Content */}
      {!data ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Skeleton height={420} className="lg:col-span-4 rounded-xl3" />
          <Skeleton height={420} className="lg:col-span-8 rounded-xl4" />
        </div>
      ) : story ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Story List Rail */}
          <aside className="lg:col-span-4 space-y-2.5" aria-label="素材列表">
            {filtered.map((item) => {
              const active = item.id === story.id;
              const fictional = isFictionalStory(item);
              const outlineCount = Object.keys(item.outlines || {}).length;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelected(item.id)}
                  className={cx(
                    "w-full text-left rounded-xl3 border p-4 transition-all duration-200 flex items-start gap-3",
                    active
                      ? "bg-surface border-coral-400 ring-2 ring-coral-500/25 shadow-lift"
                      : "bg-surface/85 border-line hover:border-line-strong hover:bg-surface shadow-soft",
                  )}
                >
                  <span
                    className={cx(
                      "w-9 h-9 rounded-2xl border grid place-items-center shrink-0 mt-0.5",
                      fictional
                        ? "bg-butter-50 text-butter-700 border-butter-100"
                        : "bg-mint-50 text-mint-700 border-mint-100",
                    )}
                  >
                    {fictional ? <AlertTriangle size={16} /> : <FileText size={16} />}
                  </span>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {fictional ? (
                        <Tag tone="butter">假设情境</Tag>
                      ) : (
                        <Tag tone="mint">真实经历</Tag>
                      )}
                      {item.confirmed ? (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-mint-700">
                          <CheckCircle2 size={12} />
                          已核对
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-coral-600">待核对</span>
                      )}
                    </div>

                    <div className="text-[14.5px] font-semibold text-ink leading-snug line-clamp-2">
                      {item.title}
                    </div>

                    <div className="flex items-center justify-between text-[11.5px] text-ink-3 num">
                      <span>{formatDate(item.createdAt)}</span>
                      {outlineCount > 0 && (
                        <span className="text-sky-600 font-medium">{outlineCount} 档提纲</span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </aside>

          {/* Story Editor & 3-Length Outline Generator */}
          <div className="lg:col-span-8 min-w-0">
            <StoryEditor key={story.id} story={story} refresh={reload} />
          </div>
        </div>
      ) : (
        <EmptyState
          title={search || sourceFilter !== "all" ? "没有找到匹配的素材" : "你的经历素材库还是空的"}
          mark={<BookMarked size={22} />}
          action={
            search || sourceFilter !== "all" ? (
              <Button
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setSourceFilter("all");
                }}
              >
                清空筛选条件
              </Button>
            ) : (
              <Button variant="primary" icon={<Plus size={16} />} onClick={() => setCreating(true)}>
                记录第一段真实经历
              </Button>
            )
          }
        >
          {search || sourceFilter !== "all"
            ? "试试更换搜索关键词或切换上方的来源标签。"
            : "点击上方「新增经历素材」手动录入，或在每次练习复盘页一键将高分回答存为素材。"}
        </EmptyState>
      )}
    </div>
  );
}

function ManualStoryCard({
  onSaved,
  onCancel,
}: {
  onSaved: (story: Story) => Promise<void>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState("");
  const [highlight, setHighlight] = useState("");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const toast = useToast();
  const requestId = useMemo(() => crypto.randomUUID(), []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const mergedContent = highlight.trim()
        ? `【核心亮点】${highlight.trim()}\n\n${content.trim()}`
        : content;
      const story = await post<Story>("/coach/stories/manual", {
        title,
        content: mergedContent,
        requestId,
      });
      await onSaved(story);
      toast.push("真实经历素材已保存，核对确认后即可生成三档提纲。");
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Reveal>
      <Card
        className="rounded-xl4 border-coral-200 space-y-5"
        style={{ background: "var(--hero-gradient)" }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Tag tone="mint">真实经历录入</Tag>
              <Tag tone="butter">保存后可核对确认</Tag>
            </div>
            <h2 className="mt-2 text-[20px] font-semibold tracking-tight text-ink">
              记录一段亲身参与的真实经历
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="关闭新建面板"
            className="w-8 h-8 rounded-full bg-surface/80 border border-line grid place-items-center text-ink-3 hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="经历标题" hint="必填">
              <Input
                autoFocus
                maxLength={160}
                required
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="例如：商品列表接口 P99 从 800ms 降至 120ms"
              />
            </Field>
            <Field label="一句话能力亮点" hint="选填">
              <Input
                maxLength={160}
                value={highlight}
                onChange={(event) => setHighlight(event.target.value)}
                placeholder="例如：独立定位慢查询并完成索引与缓存权衡"
              />
            </Field>
          </div>

          <Field label="背景、个人关键动作、取舍依据与量化结果" hint={`${content.length} / 16000 字`}>
            <Textarea
              rows={6}
              minLength={2}
              maxLength={16000}
              required
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="建议包含：1）业务背景与痛点；2）你本人承担的具体动作（用「我」而非「我们」）；3）备选方案与取舍理由；4）可验证的结果数据与复盘反思。"
            />
          </Field>

          {error && <p className="text-[13px] text-coral-600 font-medium">{error}</p>}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              variant="primary"
              loading={busy}
              iconRight={<ArrowRight size={15} />}
            >
              保存到经历素材库
            </Button>
            <Button type="button" variant="ghost" onClick={onCancel}>
              取消
            </Button>
            <span className="text-[12px] text-ink-3">保存后可随时在线修改、勾选事实确认并生成提纲。</span>
          </div>
        </form>
      </Card>
    </Reveal>
  );
}

function StoryEditor({ story, refresh }: { story: Story; refresh: () => Promise<void> }) {
  const [title, setTitle] = useState(story.title);
  const [content, setContent] = useState(story.content);
  const [confirmed, setConfirmed] = useState(story.confirmed);
  const [length, setLength] = useState<OutlineKey>("2分钟");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [copiedId, setCopiedId] = useState("");
  const toast = useToast();

  const fictional = isFictionalStory(story);
  const dirty =
    title !== story.title || content !== story.content || confirmed !== story.confirmed;
  const outline: Outline | undefined = story.outlines?.[length];

  async function action(kind: "save" | "outline" | "delete") {
    setBusy(kind);
    setError("");
    try {
      if (kind === "save") {
        await api(`/coach/stories/${story.id}`, {
          method: "PUT",
          body: JSON.stringify({ title, content, confirmed }),
        });
        toast.push(confirmed ? "素材已保存并标记为事实已核对。" : "素材修改已保存。");
      } else if (kind === "delete") {
        await api(`/coach/stories/${story.id}`, { method: "DELETE" });
        toast.push("素材已删除。");
      } else {
        await post(`/coach/stories/${story.id}/outlines`, { length });
        toast.push(`${length}表达提纲已生成。`);
      }
      await refresh();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function handleCopyOutline() {
    if (!outline) return;
    const formatted = [
      `【${story.title} · ${length}表达提纲】`,
      ...outline.sections.map(
        (sec, idx) =>
          `${idx + 1}. ${sec.label}\n   原话要点：${sec.quote}\n   表达提示：${sec.note}`,
      ),
    ].join("\n\n");
    const ok = await copyText(formatted);
    if (ok) {
      setCopiedId(`outline-${length}`);
      toast.push(`已复制 ${length} 表达提纲到剪贴板`);
      window.setTimeout(() => setCopiedId(""), 2000);
    } else {
      toast.push("复制失败，请手动选中复制", "error");
    }
  }

  async function handleCopyStory() {
    const ok = await copyText(`${title}\n\n${content}`);
    if (ok) {
      setCopiedId("story");
      toast.push("已复制素材全文到剪贴板");
      window.setTimeout(() => setCopiedId(""), 2000);
    }
  }

  return (
    <Card className="rounded-xl4 space-y-6">
      {/* Prominent Source Provenance Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-line">
        <div className="flex flex-wrap items-center gap-2">
          {fictional ? (
            <Tag tone="butter" className="font-semibold">
              <AlertTriangle size={13} />
              假设情境演练 · 请勿写入真实简历
            </Tag>
          ) : story.sourceMode === "MANUAL" ? (
            <Tag tone="mint" className="font-semibold">
              <ShieldCheck size={13} />
              真实经历 · 手动录入
            </Tag>
          ) : (
            <Tag tone="mint" className="font-semibold">
              <ShieldCheck size={13} />
              真实经历 · 源自实际作答
            </Tag>
          )}
          <span className="text-[12px] text-ink-3 num">记录于 {formatDate(story.createdAt, true)}</span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            icon={copiedId === "story" ? <Check size={14} /> : <ClipboardCopy size={14} />}
            onClick={() => void handleCopyStory()}
          >
            {copiedId === "story" ? "已复制原文" : "复制原文"}
          </Button>
          {story.sourcePracticeId && (
            <Link
              to={`/${story.sourceKind === "SIMULATION" ? "simulation" : story.sourceKind === "IMMERSIVE" ? "immersive" : "review"}/${story.sourcePracticeId}`}
              className="inline-flex items-center gap-1 h-8 px-3 rounded-full border border-line hover:border-line-strong text-[12.5px] font-medium text-ink-2 hover:text-ink transition-colors"
            >
              查看原始记录
              <ArrowUpRight size={13} />
            </Link>
          )}
        </div>
      </div>

      {fictional && (
        <div className="rounded-2xl bg-butter-50 border border-butter-200 px-4 py-3 flex items-start gap-2.5 text-[13px] text-butter-700 leading-relaxed">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <span>
            这条素材来自<strong>情境挑战或换题验证</strong>中的假设现场，仅用于训练拆解与表达结构，请勿作为个人真实履历写入简历。
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-2xl bg-coral-50 border border-coral-200 px-4 py-3 text-[13px] text-coral-700 font-medium">
          {error}
        </div>
      )}

      {/* Online Editor & Fact Confirmation */}
      <div className="space-y-4">
        <Field label="素材标题" hint="清晰点明项目与核心成果">
          <Input
            value={title}
            maxLength={160}
            onChange={(event) => setTitle(event.target.value)}
          />
        </Field>

        <Field label="事实与表达内容" hint={`${content.length} 字`}>
          <Textarea
            rows={9}
            value={content}
            maxLength={16000}
            onChange={(event) => {
              setContent(event.target.value);
              setConfirmed(false);
            }}
          />
        </Field>

        {story.originalText && (
          <details className="rounded-2xl bg-cream-100/70 border border-line px-4 py-3 text-[13px]">
            <summary className="cursor-pointer font-medium text-ink-2 select-none">
              展开对照最初保存时的原始回答
            </summary>
            <p className="mt-2.5 pt-2.5 border-t border-line text-ink-2 leading-relaxed whitespace-pre-wrap">
              {story.originalText}
            </p>
          </details>
        )}

        <div className="rounded-2xl bg-cream-100/65 border border-line p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <label className="flex items-start sm:items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
              className="mt-0.5 sm:mt-0 w-4 h-4 accent-[#FF7A59] rounded"
            />
            <span className="text-[13.5px] font-medium text-ink">
              我已核对所有数字与个人贡献边界，并明确区分了真实经历与假设情境
            </span>
          </label>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="text-[12px] text-ink-3">
              {dirty ? "有未保存改动" : story.confirmed ? "事实已确认" : "待确认事实"}
            </span>
            <Button
              variant="primary"
              size="sm"
              disabled={!dirty || !title.trim() || content.trim().length < 2}
              loading={busy === "save"}
              onClick={() => void action("save")}
            >
              保存确认
            </Button>
          </div>
        </div>
      </div>

      {/* 30s / 2min / 5min Outline Switcher & One-Click Copy */}
      <div className="pt-2 border-t border-line space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-[12px] font-semibold text-coral-600 flex items-center gap-1.5">
              <Sparkles size={14} />
              多时长表达提纲生成
            </div>
            <h3 className="mt-0.5 text-[18px] font-semibold tracking-tight text-ink">
              同一段经历，适配三种面试节奏
            </h3>
          </div>

          {outline && (
            <Button
              size="sm"
              variant="soft"
              icon={
                copiedId === `outline-${length}` ? (
                  <Check size={14} />
                ) : (
                  <ClipboardCopy size={14} />
                )
              }
              onClick={() => void handleCopyOutline()}
            >
              {copiedId === `outline-${length}` ? `已复制 ${length} 提纲` : `一键复制 ${length} 提纲`}
            </Button>
          )}
        </div>

        {/* 3-Stage Length Selector Cards */}
        <div
          className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
          role="tablist"
          aria-label="选择表达时长"
        >
          {OUTLINE_TABS.map((tab) => {
            const active = length === tab.key;
            const ready = Boolean(story.outlines?.[tab.key]);
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setLength(tab.key)}
                className={cx(
                  "rounded-2xl border px-3.5 py-3 text-left transition-all",
                  active
                    ? "bg-coral-50/75 border-coral-400 shadow-soft"
                    : "bg-cream-100/50 border-line hover:border-line-strong",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] font-semibold text-ink">{tab.title}</span>
                  {ready && (
                    <span className="w-2 h-2 rounded-full bg-mint-500" title="已生成" />
                  )}
                </div>
                <div className="text-[11.5px] text-ink-3 mt-0.5">{tab.sub}</div>
              </button>
            );
          })}
        </div>

        {outline ? (
          <div className="space-y-3">
            {outline.sections.map((section, index) => (
              <article
                key={index}
                className="rounded-2xl bg-cream-100/65 border border-line p-4 flex items-start gap-3.5"
              >
                <span className="num w-7 h-7 rounded-xl bg-coral-50 border border-coral-100 text-coral-700 text-[12px] font-semibold grid place-items-center shrink-0 mt-0.5">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="text-[14px] font-semibold text-ink">{section.label}</div>
                  <blockquote className="rounded-xl bg-surface border border-line px-3 py-2 text-[13.5px] text-ink leading-relaxed">
                    {section.quote}
                  </blockquote>
                  <p className="text-[12.5px] text-ink-3 leading-relaxed">{section.note}</p>
                </div>
              </article>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[12px] text-ink-3">
                {outline.source === "MODEL"
                  ? "由 AI 基于你核对后的原文事实整理，开口练习时请换成自己自然的口语节奏。"
                  : "当前为离线结构化提纲；连接模型后可按字数与语速精细生成。"}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={dirty || !story.confirmed}
                loading={busy === "outline"}
                onClick={() => void action("outline")}
              >
                重新生成 {length} 提纲
              </Button>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-line-strong bg-cream-100/45 p-6 text-center space-y-3">
            <div className="w-10 h-10 rounded-2xl bg-butter-50 border border-butter-100 text-butter-700 grid place-items-center mx-auto">
              <Sparkles size={18} />
            </div>
            <div>
              <p className="text-[14px] font-semibold text-ink">
                尚未生成「{OUTLINE_TABS.find((t) => t.key === length)?.title}」提纲
              </p>
              <p className="mt-1 text-[12.5px] text-ink-3">
                {!story.confirmed || dirty
                  ? "请先在上方勾选「我已核对所有数字与个人贡献边界」并点击「保存确认」，即可一键生成。"
                  : "事实已确认，点击下方按钮即可按该时长组织表达要点。"}
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              disabled={dirty || !story.confirmed}
              loading={busy === "outline"}
              onClick={() => void action("outline")}
            >
              生成 {length} 表达提纲
            </Button>
          </div>
        )}
      </div>

      {/* Danger Zone */}
      <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-3 text-[12.5px]">
        {deleting ? (
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-coral-600 font-medium">
              确认删除这条素材吗？删除后不可恢复（原练习复盘记录仍会保留）。
            </span>
            <Button
              variant="danger"
              size="sm"
              loading={busy === "delete"}
              onClick={() => void action("delete")}
            >
              确认删除
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDeleting(false)}>
              取消
            </Button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setDeleting(true)}
            className="inline-flex items-center gap-1.5 text-ink-3 hover:text-coral-600 transition-colors"
          >
            <Trash2 size={13} />
            删除这条素材
          </button>
        )}
      </div>
    </Card>
  );
}
