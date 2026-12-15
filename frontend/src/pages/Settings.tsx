import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowUpRight,
  AudioLines,
  CheckCircle2,
  Clock3,
  Cpu,
  KeyRound,
  MessageSquareText,
  Plus,
  RefreshCcw,
  Scale,
  ServerCog,
  Sparkles,
  Trash2,
} from "lucide-react";
import { api } from "../api";
import { Button, Card, Eyebrow, Field, Input, Segmented, Select, Tag, cx } from "../ui/core";
import { useToast } from "../ui/overlays";
import type { Engine } from "../coach/types";
import { formatDate, usePageTitle } from "./shared";

type Profile = {
  id: string;
  name: string;
  provider: string;
  baseUrl: string;
  model: string;
  format: string;
  hasKey: boolean;
  liveSupported: boolean;
};

type Preset = { id: string; name: string; baseUrl: string; models: string[]; format: string };
type Config = { profiles: Profile[]; presets: Preset[]; routes: Record<string, string>; allowLocal: boolean };

type ConnectionCheckState = {
  state: "AVAILABLE" | "UNAVAILABLE" | "NOT_CHECKED" | "NOT_CONFIGURED" | "EXPIRED" | string;
  checkedAt?: string | null;
  expiresAt?: string | null;
  errorCode?: string | null;
  scope?: string;
};

type ExtendedEngine = Engine & {
  dialogueModel?: string;
  dialogueConfigured?: boolean;
  connections?: {
    dialogue?: ConnectionCheckState;
    grading?: ConnectionCheckState;
  };
};

type LiveVoiceStatus = {
  configured: boolean;
  provider: string;
  providerName: string;
  voices: { id: string; name: string }[];
  message?: string;
};

const emptyForm = {
  name: "阶跃面试教练",
  provider: "stepfun",
  baseUrl: "https://api.stepfun.com/v1",
  model: "step-5-preview",
  apiKey: "",
  format: "schema",
};

const routeMeta: [string, string, string][] = [
  ["dialogue", "面试对话", "识别回答意图、自然澄清与多轮动态追问"],
  ["grading", "训练与评分", "简历深挖地图、原话证据评分与二次复核"],
  ["voice", "语音转写与播报", "经典转写模式及面试官问题语音合成（StepFun）"],
  ["live", "Live 原生双向语音", "StepAudio / OpenAI Realtime / 千问 Omni 实时流"],
];

function statePresentation(info?: ConnectionCheckState): {
  label: string;
  tone: "mint" | "coral" | "butter" | "sky" | undefined;
  dot: string;
} {
  switch (info?.state) {
    case "AVAILABLE":
      return { label: "连接健康", tone: "mint", dot: "bg-mint-500 pulse-dot" };
    case "UNAVAILABLE":
      return {
        label: info.errorCode ? `检测未通过 (${info.errorCode})` : "连接不可用",
        tone: "coral",
        dot: "bg-coral-500",
      };
    case "EXPIRED":
      return { label: "检测已过 10 分钟有效期", tone: "butter", dot: "bg-butter-500" };
    case "NOT_CHECKED":
      return { label: "已配置密钥 · 待检测", tone: "sky", dot: "bg-sky-500" };
    default:
      return { label: "未配置（离线模式）", tone: undefined, dot: "bg-ink-4" };
  }
}

export function Settings() {
  usePageTitle("模型与语音设置");
  const [view, setView] = useState<"routing" | "profiles">("routing");
  const [editing, setEditing] = useState(false);
  const [data, setData] = useState<Config>();
  const [engine, setEngine] = useState<ExtendedEngine>();
  const [liveStatus, setLiveStatus] = useState<LiveVoiceStatus | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState("");
  const [catalog, setCatalog] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState("");
  const [avatarCfg, setAvatarCfg] = useState<{
    enabled: boolean;
    provider: "livetalking" | "whep";
    endpoint: string;
  }>({ enabled: false, provider: "livetalking", endpoint: "" });
  const [avatarCheckMsg, setAvatarCheckMsg] = useState("");
  const toast = useToast();

  async function load() {
    const [config, status, voice, avatar] = await Promise.all([
      api<Config>("/models"),
      api<ExtendedEngine>("/coach/ai/status"),
      api<LiveVoiceStatus>("/immersive/live/status").catch(() => null),
      api<{ enabled: boolean; provider: "livetalking" | "whep"; endpoint: string }>("/avatar/config").catch(() => null),
    ]);
    setData(config);
    setEngine(status);
    setLiveStatus(voice);
    if (avatar) setAvatarCfg(avatar);
    window.dispatchEvent(new Event("model-settings-changed"));
  }

  useEffect(() => {
    void load().catch((problem) => setError((problem as Error).message));
  }, []);

  async function run(label: string, work: () => Promise<string | void>) {
    setBusy(label);
    setError("");
    try {
      const message = await work();
      if (message) toast.push(message);
    } catch (problem) {
      setError((problem as Error).message);
      await load().catch(() => undefined);
    } finally {
      setBusy("");
    }
  }

  async function checkPurpose(purpose: "dialogue" | "grading") {
    await run(`check-${purpose}`, async () => {
      const result = await api<{ message: string }>(
        `/coach/ai/check?purpose=${encodeURIComponent(purpose)}`,
        { method: "POST" },
      );
      await load();
      return `${purpose === "dialogue" ? "面试对话" : "训练与评分"}：${result.message}`;
    });
  }

  async function checkAllPurposes() {
    await run("check-all", async () => {
      const tasks: Promise<unknown>[] = [];
      if (engine?.dialogueConfigured) {
        tasks.push(api("/coach/ai/check?purpose=dialogue", { method: "POST" }));
      }
      if (engine?.configured) {
        tasks.push(api("/coach/ai/check?purpose=grading", { method: "POST" }));
      }
      await Promise.all(tasks);
      await load();
      return "已完成文本对话与评分通道连接检测。";
    });
  }

  function choosePreset(id: string) {
    const preset = data?.presets.find((item) => item.id === id);
    if (!preset) return;
    setForm({
      ...emptyForm,
      provider: preset.id,
      name: preset.name,
      baseUrl: preset.baseUrl,
      model: preset.models[0] || "",
      format: preset.format,
      apiKey: "",
    });
    setEditId("");
    setCatalog(preset.models);
  }

  function editProfile(profile: Profile) {
    setView("profiles");
    setEditing(true);
    setEditId(profile.id);
    setForm({
      name: profile.name,
      provider: profile.provider,
      baseUrl: profile.baseUrl,
      model: profile.model,
      format: profile.format,
      apiKey: "",
    });
    setCatalog([]);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const isCreating = !editId;
    await run("save", async () => {
      const result = await api<{ id: string }>(editId ? `/models/${editId}` : "/models", {
        method: editId ? "PUT" : "POST",
        body: JSON.stringify(form),
      });
      setEditId(result.id);
      setForm((current) => ({ ...current, apiKey: "" }));
      const autoBound: string[] = [];
      if (isCreating) {
        const lowerModel = form.model.toLowerCase();
        const isRealtime = lowerModel.includes("realtime") || form.provider === "qwen-live";
        const routes = data?.routes || {};
        const targets: Array<[string, string]> = isRealtime
          ? [["live", "Live 实时语音"]]
          : [
              ["dialogue", "面试对话"],
              ["grading", "训练与评分"],
              ...(form.provider === "stepfun" &&
              form.baseUrl.trim().replace(/\/+$/, "") === "https://api.stepfun.com/v1"
                ? ([["voice", "语音转写与播报"]] as Array<[string, string]>)
                : []),
            ];
        for (const [purpose, label] of targets) {
          if (!routes[purpose]) {
            try {
              await api(`/models/routes/${purpose}`, {
                method: "PUT",
                body: JSON.stringify({ profileId: result.id }),
              });
              autoBound.push(label);
            } catch {
              /* ignore incompatible optional route */
            }
          }
        }
      }
      await load();
      return autoBound.length > 0
        ? `模型密钥已加密保存，并已自动绑定到：${autoBound.join("、")}。`
        : "模型密钥已加密保存至服务端，可在「用途分配」中启用。";
    });
  }

  const dialogueConn = statePresentation(engine?.connections?.dialogue);
  const gradingConn = statePresentation(engine?.connections?.grading);

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <Eyebrow>MODEL & VOICE ROUTING</Eyebrow>
          <h1 className="mt-2 text-[28px] sm:text-[32px] font-semibold tracking-tight text-ink">
            模型与语音设置
          </h1>
          <p className="mt-1.5 text-[14.5px] text-ink-2 max-w-[620px] leading-relaxed">
            支持按「面试接话 / 证据评分 / 语音播报 / Live 实时流」独立分配模型。密钥仅加密存于本机服务端，绝不回传前端。
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Tag tone={engine?.configured ? "mint" : "butter"}>
            {engine?.configured ? "AI 服务已配置" : "离线练习模式"}
          </Tag>
          {(engine?.configured || engine?.dialogueConfigured) && (
            <Button
              size="sm"
              variant="outline"
              loading={busy === "check-all"}
              disabled={!!busy}
              icon={<RefreshCcw size={14} />}
              onClick={() => void checkAllPurposes()}
            >
              一键检测全部通道
            </Button>
          )}
        </div>
      </header>

      {error && (
        <div className="os-inline-error" role="alert">
          <AlertCircle size={16} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* FR-DEF-04: Per-Purpose Connection Health Dashboard */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4" aria-label="各用途连接健康状态">
        {/* 1. Dialogue Connection */}
        <Card className="!p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-ink">
                <span className="w-8 h-8 rounded-xl bg-coral-50 text-coral-600 grid place-items-center">
                  <MessageSquareText size={16} />
                </span>
                面试对话通道
              </span>
              <Tag tone={dialogueConn.tone} plain>
                <span className={cx("w-1.5 h-1.5 rounded-full", dialogueConn.dot)} />
                {dialogueConn.label}
              </Tag>
            </div>

            <div className="rounded-2xl bg-cream/70 border border-line/70 px-3.5 py-2.5 text-[12.5px]">
              <div className="text-ink-3">当前分配模型</div>
              <div className="font-semibold text-ink truncate mt-0.5">
                {engine?.dialogueConfigured ? engine.dialogueModel || engine.model : "未配置密钥"}
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-[11.5px] text-ink-3">
              <Clock3 size={12} className="shrink-0" />
              <span>
                最近检测：
                {engine?.connections?.dialogue?.checkedAt
                  ? formatDate(engine.connections.dialogue.checkedAt, true)
                  : "尚未执行检测"}
              </span>
            </div>
          </div>

          <Button
            size="sm"
            variant="soft"
            block
            disabled={!!busy || !engine?.dialogueConfigured}
            loading={busy === "check-dialogue"}
            icon={<RefreshCcw size={13} />}
            onClick={() => void checkPurpose("dialogue")}
          >
            检测面试对话连接
          </Button>
        </Card>

        {/* 2. Grading Connection */}
        <Card className="!p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-ink">
                <span className="w-8 h-8 rounded-xl bg-mint-50 text-mint-600 grid place-items-center">
                  <Scale size={16} />
                </span>
                训练与评分通道
              </span>
              <Tag tone={gradingConn.tone} plain>
                <span className={cx("w-1.5 h-1.5 rounded-full", gradingConn.dot)} />
                {gradingConn.label}
              </Tag>
            </div>

            <div className="rounded-2xl bg-cream/70 border border-line/70 px-3.5 py-2.5 text-[12.5px]">
              <div className="text-ink-3">当前分配模型</div>
              <div className="font-semibold text-ink truncate mt-0.5">
                {engine?.configured ? `${engine.provider} · ${engine.model}` : "未配置密钥"}
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-[11.5px] text-ink-3">
              <Clock3 size={12} className="shrink-0" />
              <span>
                最近检测：
                {engine?.connections?.grading?.checkedAt
                  ? formatDate(engine.connections.grading.checkedAt, true)
                  : "尚未执行检测"}
              </span>
            </div>
          </div>

          <Button
            size="sm"
            variant="mint"
            block
            disabled={!!busy || !engine?.configured}
            loading={busy === "check-grading"}
            icon={<RefreshCcw size={13} />}
            onClick={() => void checkPurpose("grading")}
          >
            检测训练评分连接
          </Button>
        </Card>

        {/* 3. Voice & Live Status */}
        <Card className="!p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-ink">
                <span className="w-8 h-8 rounded-xl bg-sky-50 text-sky-600 grid place-items-center">
                  <AudioLines size={16} />
                </span>
                语音与实时流通道
              </span>
              <Tag tone={liveStatus?.configured ? "mint" : "butter"} plain>
                <span
                  className={cx(
                    "w-1.5 h-1.5 rounded-full",
                    liveStatus?.configured ? "bg-mint-500 pulse-dot" : "bg-butter-500",
                  )}
                />
                {liveStatus?.configured ? "语音已就绪" : "浏览器朗读兜底"}
              </Tag>
            </div>

            <div className="rounded-2xl bg-cream/70 border border-line/70 px-3.5 py-2.5 text-[12.5px]">
              <div className="text-ink-3">当前语音供应商</div>
              <div className="font-semibold text-ink truncate mt-0.5">
                {liveStatus?.configured
                  ? `${liveStatus.providerName} · ${liveStatus.voices.length} 种音色`
                  : "未配置（仍支持文字与系统语音兜底）"}
              </div>
            </div>

            <div className="text-[11.5px] text-ink-3 leading-snug">
              实时语音双向流需进入面试大厅或房间试听与建立连接验证。
            </div>
          </div>

          <Link
            to="/immersive"
            className="os-btn os-btn--sky os-btn--sm os-btn--block"
          >
            前往面试大厅试听音色 <ArrowUpRight size={13} />
          </Link>
        </Card>
      </section>

      {/* Sub-view Switcher */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <Segmented
          ariaLabel="模型管理视图"
          value={view}
          onChange={setView}
          options={[
            { value: "routing", label: "用途分配路由" },
            { value: "profiles", label: "供应商密钥库", hint: `${data?.profiles.length || 0}` },
          ]}
        />

        {view === "profiles" && (
          <Button
            variant="primary"
            icon={<Plus size={16} />}
            onClick={() => {
              setEditing(true);
              setEditId("");
              setForm(emptyForm);
              setCatalog([]);
            }}
          >
            新增供应商配置
          </Button>
        )}
      </div>

      {view === "routing" ? (
        <>
          <Card className="!p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-semibold text-ink">按任务场景分配模型</h2>
                <p className="text-[13px] text-ink-3 mt-0.5">
                  推荐用低延迟模型负责「面试对话」实时接话，用强推理模型负责「训练与评分」证据复核。
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ink-2 bg-cream px-3 py-1.5 rounded-full border border-line">
                <Cpu size={14} className="text-coral-500" />
                默认主模型：{engine?.model || "读取中"}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {routeMeta.map(([key, title, description]) => (
                <label
                  key={key}
                  className="rounded-2xl border border-line bg-cream/40 hover:bg-cream/80 transition-colors p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-[14.5px] font-semibold text-ink">
                      <ServerCog size={16} className="text-coral-600" />
                      <span>{title}</span>
                    </div>
                    <p className="text-[12.5px] text-ink-3 leading-relaxed">{description}</p>
                  </div>

                  <Select
                    aria-label={title}
                    disabled={!!busy || !data}
                    value={data?.routes[key] || ""}
                    onChange={(event) =>
                      void run("route", async () => {
                        await api(`/models/routes/${key}`, {
                          method: "PUT",
                          body: JSON.stringify({ profileId: event.target.value }),
                        });
                        await load();
                        return `已更新「${title}」模型路由，下次请求立即生效。`;
                      })
                    }
                  >
                    <option value="">沿用服务端环境变量默认配置</option>
                    {data?.profiles
                      .filter((profile) =>
                        key === "live"
                          ? profile.liveSupported
                          : key === "voice"
                            ? profile.provider === "stepfun" &&
                              profile.baseUrl === "https://api.stepfun.com/v1"
                            : !/realtime/i.test(profile.model) && profile.provider !== "qwen-live",
                      )
                      .map((profile) => (
                        <option value={profile.id} key={profile.id}>
                          {profile.name} · {profile.model}
                        </option>
                      ))}
                  </Select>
                </label>
              ))}
            </div>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="!p-5 space-y-2">
              <span className="w-9 h-9 rounded-xl bg-coral-50 text-coral-600 grid place-items-center">
                <KeyRound size={18} />
              </span>
              <h3 className="text-[15px] font-semibold text-ink">密钥单向加密存储</h3>
              <p className="text-[12.5px] text-ink-2 leading-relaxed">
                API Key 为只写字段，加密保存在后端数据库，不进入浏览器存储或个人数据导出包。
              </p>
            </Card>
            <Card className="!p-5 space-y-2">
              <span className="w-9 h-9 rounded-xl bg-mint-50 text-mint-600 grid place-items-center">
                <CheckCircle2 size={18} />
              </span>
              <h3 className="text-[15px] font-semibold text-ink">离线模式优雅降级</h3>
              <p className="text-[12.5px] text-ink-2 leading-relaxed">
                未配置密钥时仍可加载示例数据、浏览题库、记录草稿与使用浏览器语音朗读，绝不白屏报错。
              </p>
            </Card>
            <Card className="!p-5 space-y-2">
              <span className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 grid place-items-center">
                <Sparkles size={18} />
              </span>
              <h3 className="text-[15px] font-semibold text-ink">检测有效期隔离</h3>
              <p className="text-[12.5px] text-ink-2 leading-relaxed">
                每次连接检测按账号、用途与配置指纹独立记录（有效期 10 分钟），修改模型后自动标记重新检测。
              </p>
            </Card>
          </div>
        </>
      ) : (
        <div className={cx("grid grid-cols-1 gap-5", editing && "lg:grid-cols-12")}>
          {editing && (
            <Card className="lg:col-span-5 !p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Eyebrow>{editId ? "EDIT PROFILE" : "NEW PROVIDER"}</Eyebrow>
                  <h2 className="mt-1 text-[19px] font-semibold text-ink">
                    {editId ? "编辑供应商配置" : "添加模型供应商"}
                  </h2>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEditing(false);
                    setForm(emptyForm);
                    setEditId("");
                  }}
                >
                  收起 ×
                </Button>
              </div>

              {data?.presets && data.presets.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {data.presets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => choosePreset(preset.id)}
                      className={cx(
                        "h-8 px-3 rounded-full text-[12px] font-medium border transition-colors",
                        form.provider === preset.id
                          ? "bg-coral-50 border-coral-200 text-coral-700 font-semibold"
                          : "bg-cream border-line text-ink-2 hover:text-ink",
                      )}
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              )}

              <form onSubmit={save} autoComplete="off" className="space-y-3.5">
                <Field label="配置名称">
                  <Input
                    required
                    maxLength={80}
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                    placeholder="例如：阶跃主模型 / DeepSeek 评分"
                  />
                </Field>

                <Field label="接口地址 · Base URL" hint="HTTPS">
                  <Input
                    required
                    type="url"
                    value={form.baseUrl}
                    onChange={(event) => {
                      setForm({ ...form, baseUrl: event.target.value, apiKey: "" });
                      setCatalog([]);
                    }}
                    placeholder={
                      form.provider === "qwen-live"
                        ? "https://业务空间ID.cn-beijing.maas.aliyuncs.com/api-ws/v1"
                        : "https://api.stepfun.com/v1"
                    }
                  />
                </Field>

                <Field label="API Key" hint={editId ? "留空则保留已存密钥" : "只写加密"}>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    maxLength={4096}
                    value={form.apiKey}
                    onChange={(event) => setForm({ ...form, apiKey: event.target.value })}
                    placeholder={editId ? "留空保留当前密钥" : "粘贴供应商 API Key"}
                  />
                </Field>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!!busy || form.provider === "qwen-live" || (!form.apiKey && !editId)}
                    loading={busy === "catalog"}
                    onClick={() =>
                      void run("catalog", async () => {
                        const models = form.apiKey
                          ? await api<string[]>("/models/catalog", {
                              method: "POST",
                              body: JSON.stringify(form),
                            })
                          : await api<string[]>(`/models/${editId}/catalog`);
                        setCatalog(models);
                        return `已拉取 ${models.length} 个可用模型。`;
                      })
                    }
                  >
                    拉取可用模型列表
                  </Button>
                </div>

                {catalog.length > 0 && (
                  <Field label="从列表快速选择">
                    <Select
                      value={catalog.includes(form.model) ? form.model : ""}
                      onChange={(event) => setForm({ ...form, model: event.target.value })}
                    >
                      <option value="" disabled>
                        选择模型 ID
                      </option>
                      {catalog.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}

                <Field label="模型 ID">
                  <Input
                    required
                    maxLength={160}
                    value={form.model}
                    onChange={(event) => setForm({ ...form, model: event.target.value })}
                    placeholder="例如：step-5-preview / deepseek-chat"
                  />
                </Field>

                <Field label="结构化 JSON 输出模式">
                  <Select
                    value={form.format}
                    onChange={(event) => setForm({ ...form, format: event.target.value })}
                  >
                    <option value="schema">严格 JSON Schema（推荐 StepFun / OpenAI）</option>
                    <option value="json">标准 JSON Object（推荐 DeepSeek / 千问）</option>
                    <option value="prompt">仅提示词约束（兼容自定义代理）</option>
                  </Select>
                </Field>

                <div className="flex items-center gap-2 pt-2">
                  <Button variant="primary" type="submit" loading={busy === "save"}>
                    保存供应商配置
                  </Button>
                  {editId && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setEditId("");
                        setForm(emptyForm);
                        setCatalog([]);
                      }}
                    >
                      切换为新建
                    </Button>
                  )}
                </div>
              </form>
            </Card>
          )}

          <Card className={cx(editing ? "lg:col-span-7" : "col-span-1", "!p-6 space-y-4")}>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[18px] font-semibold text-ink">已保存的供应商密钥</h2>
                <p className="text-[12.5px] text-ink-3 mt-0.5">
                  共 {data?.profiles.length || 0} 套个人配置
                </p>
              </div>
              {!editing && (
                <Button
                  size="sm"
                  variant="soft"
                  icon={<Plus size={14} />}
                  onClick={() => setEditing(true)}
                >
                  添加配置
                </Button>
              )}
            </div>

            {!data?.profiles.length ? (
              <div className="rounded-2xl border border-dashed border-line bg-cream/50 p-8 text-center space-y-2">
                <ServerCog size={24} className="mx-auto text-ink-3" />
                <p className="text-[14px] font-semibold text-ink">暂未添加个人供应商配置</p>
                <p className="text-[12.5px] text-ink-3 max-w-[38ch] mx-auto">
                  若服务端已配置全局环境变量密钥可直接正常使用；也可在此添加你自己的供应商密钥并按用途分配。
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {data.profiles.map((profile) => {
                  const usedBy = Object.entries(data.routes)
                    .filter(([, id]) => id === profile.id)
                    .map(
                      ([purpose]) =>
                        ({
                          dialogue: "面试对话",
                          grading: "训练评分",
                          voice: "语音转写",
                          live: "Live 实时流",
                        })[purpose] || purpose,
                    );

                  return (
                    <article
                      key={profile.id}
                      className="rounded-2xl border border-line bg-cream/40 p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Tag tone="butter" plain>
                            {profile.provider}
                          </Tag>
                          <strong className="text-[15px] font-semibold text-ink">
                            {profile.name}
                          </strong>
                          <span className="text-[12.5px] text-ink-3 font-mono">{profile.model}</span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={
                              !!busy ||
                              /realtime/i.test(profile.model) ||
                              profile.provider === "qwen-live"
                            }
                            loading={busy === profile.id}
                            onClick={() =>
                              void run(profile.id, async () => {
                                const result = await api<{ message: string }>(
                                  `/models/${profile.id}/check`,
                                  { method: "POST" },
                                );
                                await load();
                                return `${profile.name}：${result.message}`;
                              })
                            }
                          >
                            检测
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => editProfile(profile)}>
                            编辑
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<Trash2 size={13} />}
                            onClick={() => setDeleting(profile.id)}
                          >
                            删除
                          </Button>
                        </div>
                      </div>

                      <div className="text-[12px] text-ink-3 truncate">{profile.baseUrl}</div>

                      <div className="flex items-center gap-2 flex-wrap text-[12px]">
                        <span className="text-mint-700 font-medium">● 密钥已加密保存</span>
                        {usedBy.map((u) => (
                          <span
                            key={u}
                            className="px-2 py-0.5 rounded-full bg-coral-50 text-coral-700 font-medium text-[11px]"
                          >
                            已绑定：{u}
                          </span>
                        ))}
                      </div>

                      {deleting === profile.id && (
                        <div className="rounded-xl bg-coral-50 border border-coral-200 p-3 flex items-center justify-between gap-3 flex-wrap text-[12.5px]">
                          <span className="text-coral-700 font-medium">
                            删除后，绑定该配置的用途将自动回退至服务端默认配置。
                          </span>
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              variant="danger"
                              loading={busy === "delete"}
                              onClick={() =>
                                void run("delete", async () => {
                                  await api(`/models/${profile.id}`, { method: "DELETE" });
                                  setDeleting("");
                                  if (editId === profile.id) {
                                    setEditId("");
                                    setForm(emptyForm);
                                  }
                                  await load();
                                  return "已删除该供应商配置。";
                                })
                              }
                            >
                              确认删除
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => setDeleting("")}>
                              取消
                            </Button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Realtime Photorealistic Digital Human (WebRTC / LiveTalking) Card */}
      <Card className="!p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <Eyebrow>PHOTOREALISTIC DIGITAL HUMAN · WEBRTC</Eyebrow>
            <h2 className="mt-1 text-[18px] font-semibold text-ink">
              实时真人视频数字人引擎（WebRTC / LiveTalking）
            </h2>
            <p className="mt-1 text-[13px] text-ink-2 leading-relaxed max-w-[680px]">
              接入本地 GPU 开源 LiveTalking（MuseTalk / EchoMimicV2 / LivePortrait，可直接使用项目内写实肖像{" "}
              <code className="px-1.5 py-0.5 rounded bg-cream text-[12px]">/avatars/realistic/&#123;lin,shen,lu&#125;.png</code>
              ）或云端 WHEP 实时数字人网关，在面试间切换「真人视频」即可实现神经唇音同步与真人上半身动作。
            </p>
          </div>
          <Tag tone={avatarCfg.enabled && avatarCfg.endpoint ? "mint" : "butter"}>
            {avatarCfg.enabled && avatarCfg.endpoint ? "已启用真人视频引擎" : "当前使用内置 3D / 光球"}
          </Tag>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-3">
            <Field label="协议类型">
              <Select
                value={avatarCfg.provider}
                onChange={(e) =>
                  setAvatarCfg((prev) => ({
                    ...prev,
                    provider: e.target.value as "livetalking" | "whep",
                  }))
                }
              >
                <option value="livetalking">LiveTalking（本地 GPU / 自托管）</option>
                <option value="whep">标准 WHEP（云端 WebRTC 网关）</option>
              </Select>
            </Field>
          </div>

          <div className="md:col-span-6">
            <Field label="数字人服务地址" hint="例如 http://127.0.0.1:8010">
              <Input
                value={avatarCfg.endpoint}
                onChange={(e) =>
                  setAvatarCfg((prev) => ({ ...prev, endpoint: e.target.value }))
                }
                placeholder="http://127.0.0.1:8010"
              />
            </Field>
          </div>

          <div className="md:col-span-3 flex items-center gap-2 pb-1">
            <label className="inline-flex items-center gap-2 text-[13px] font-medium text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={avatarCfg.enabled}
                onChange={(e) =>
                  setAvatarCfg((prev) => ({ ...prev, enabled: e.target.checked }))
                }
                className="accent-coral-500"
              />
              <span>启用真人视频模式</span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            size="sm"
            variant="primary"
            loading={busy === "avatar-save"}
            disabled={!!busy}
            onClick={() =>
              void run("avatar-save", async () => {
                const saved = await api<{
                  enabled: boolean;
                  provider: "livetalking" | "whep";
                  endpoint: string;
                }>("/avatar/config", {
                  method: "PUT",
                  body: JSON.stringify(avatarCfg),
                });
                setAvatarCfg(saved);
                return "真人视频数字人配置已保存。";
              })
            }
          >
            保存数字人配置
          </Button>
          <Button
            size="sm"
            variant="outline"
            loading={busy === "avatar-check"}
            disabled={!!busy || !avatarCfg.endpoint.trim()}
            onClick={() =>
              void run("avatar-check", async () => {
                const res = await api<{ reachable: boolean; message: string }>("/avatar/check", {
                  method: "POST",
                  body: JSON.stringify(avatarCfg),
                });
                setAvatarCheckMsg(res.message);
                return res.message;
              })
            }
          >
            检测服务连通性
          </Button>
          {avatarCheckMsg && (
            <span className="text-[12.5px] text-ink-2">{avatarCheckMsg}</span>
          )}
        </div>
      </Card>
    </div>
  );
}
