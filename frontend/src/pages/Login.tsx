import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  AudioLines,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  FileCheck2,
  Moon,
  Sparkles,
  Sun,
} from "lucide-react";
import { api, setToken } from "../api";
import { BrandMark, Button, Card, Field, Input, Segmented, Tag } from "../ui/core";
import { usePreferences } from "../ui/overlays";
import { usePageTitle } from "./shared";

type User = { id: string; email: string; displayName: string; roles: string[] };

export default function Login({ setUser }: { setUser: (user: User) => void }) {
  usePageTitle("欢迎进入澄镜");
  const navigate = useNavigate();
  const { isDark, toggleTheme } = usePreferences();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState(import.meta.env.DEV ? "candidate@interviewos.dev" : "");
  const [password, setPassword] = useState(import.meta.env.DEV ? "Candidate123!" : "");
  const [name, setName] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api<{ token: string; user: User }>(
        mode === "register" ? "/auth/register" : "/auth/login",
        {
          method: "POST",
          body: JSON.stringify(
            mode === "register"
              ? { email, password, displayName: name, roles: ["CANDIDATE"] }
              : { email, password },
          ),
        },
      );
      setToken(result.token);
      setUser(result.user);
      navigate("/");
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col justify-between px-4 sm:px-6 lg:px-10 py-6">
      {/* Top Bar */}
      <header className="max-w-[1140px] w-full mx-auto flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5">
          <BrandMark size={38} />
          <div className="leading-tight">
            <div className="font-semibold text-[18px] tracking-tight text-ink">澄镜</div>
            <div className="text-[11.5px] text-ink-3">AI 面试成长教练</div>
          </div>
        </Link>

        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex items-center gap-2 h-10 px-4 rounded-full bg-surface border border-line shadow-soft text-[13px] font-medium text-ink-2 hover:text-ink transition-colors"
          aria-label="切换日夜主题"
        >
          {isDark ? <Sun size={16} className="text-butter-400" /> : <Moon size={16} />}
          <span>{isDark ? "切换温暖浅色" : "切换温暖夜色"}</span>
        </button>
      </header>

      {/* Main Two-Column Showcase + Auth Card */}
      <main className="max-w-[1140px] w-full mx-auto my-auto py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* Left Brand Story & Highlights */}
        <section className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-coral-50 border border-coral-100 text-coral-700 text-[12.5px] font-semibold">
            <Sparkles size={14} />
            把真实做过的事，稳稳讲清楚
          </div>

          <h1 className="text-[32px] sm:text-[42px] lg:text-[46px] font-semibold tracking-tight leading-[1.15] text-ink">
            不替你编标准答案，
            <br />
            陪你练出<span className="text-coral-500">有证据的表达。</span>
          </h1>

          <p className="text-[15.5px] text-ink-2 max-w-[540px] leading-relaxed">
            从简历深挖地图、三轮差异化 AI 面试官实时追问，到逐字原话锚定的能力复盘与 1 / 3 / 7 天间隔巩固，让每一次开口都留下看得见的进步。
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-1">
            <div className="rounded-3xl bg-surface border border-line p-4 shadow-soft space-y-2">
              <span className="w-9 h-9 rounded-2xl bg-coral-50 text-coral-600 grid place-items-center">
                <AudioLines size={18} />
              </span>
              <h2 className="text-[14.5px] font-semibold text-ink">三轮语音沉浸面试</h2>
              <p className="text-[12.5px] text-ink-3 leading-relaxed">
                3D VRM 形象与表情声波光球双引擎，一面基础、二面取舍、三面动机全真还原。
              </p>
            </div>

            <div className="rounded-3xl bg-surface border border-line p-4 shadow-soft space-y-2">
              <span className="w-9 h-9 rounded-2xl bg-mint-50 text-mint-600 grid place-items-center">
                <FileCheck2 size={18} />
              </span>
              <h2 className="text-[14.5px] font-semibold text-ink">原话证据锚定评分</h2>
              <p className="text-[12.5px] text-ink-3 leading-relaxed">
                每项得分强制校验回答原句引用；未涉及维度标为未覆盖，绝不当作 0 分误判。
              </p>
            </div>

            <div className="rounded-3xl bg-surface border border-line p-4 shadow-soft space-y-2">
              <span className="w-9 h-9 rounded-2xl bg-sky-50 text-sky-600 grid place-items-center">
                <Database size={18} />
              </span>
              <h2 className="text-[14.5px] font-semibold text-ink">一键示例离线可看</h2>
              <p className="text-[12.5px] text-ink-3 leading-relaxed">
                注册或登录后无需配置密钥，即可一键加载全套后端高并发示例数据体验闭环。
              </p>
            </div>
          </div>
        </section>

        {/* Right Auth Card */}
        <section className="lg:col-span-5">
          <Card raised className="!rounded-xl4 !p-6 sm:!p-8 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-[22px] font-semibold tracking-tight text-ink">
                  {mode === "login" ? "欢迎回来" : "创建你的训练空间"}
                </h2>
                <p className="mt-1 text-[13px] text-ink-3">
                  {mode === "login"
                    ? "登录继续上次的面试与复习进度"
                    : "注册后即可一键加载示例数据或上传简历开练"}
                </p>
              </div>
              <Tag tone="mint" plain>
                求职练习版
              </Tag>
            </div>

            <Segmented
              ariaLabel="选择登录或注册"
              value={mode}
              onChange={(next) => {
                setMode(next);
                setError("");
              }}
              className="w-full grid grid-cols-2"
              options={[
                { value: "login", label: "账号登录" },
                { value: "register", label: "注册新账号" },
              ]}
            />

            <form className="space-y-4" onSubmit={submit}>
              {mode === "register" && (
                <Field label="你的称呼" hint="面试官会这样称呼你">
                  <Input
                    value={name}
                    required
                    maxLength={60}
                    autoComplete="name"
                    placeholder="例如：林澄"
                    onChange={(event) => setName(event.target.value)}
                  />
                </Field>
              )}

              <Field label="邮箱地址">
                <Input
                  type="email"
                  value={email}
                  required
                  autoComplete="email"
                  placeholder="you@example.com"
                  onChange={(event) => setEmail(event.target.value)}
                />
              </Field>

              <Field label="登录密码" hint={mode === "register" ? "至少 8 位字符" : undefined}>
                <div className="relative">
                  <Input
                    type={visible ? "text" : "password"}
                    value={password}
                    required
                    minLength={8}
                    autoComplete={mode === "register" ? "new-password" : "current-password"}
                    placeholder="请输入密码"
                    className="!pr-11"
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setVisible((value) => !value)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full grid place-items-center text-ink-3 hover:text-ink"
                    aria-label={visible ? "隐藏密码" : "显示密码"}
                  >
                    {visible ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </Field>

              {error && (
                <div className="os-inline-error" role="alert">
                  {error}
                </div>
              )}

              <Button
                variant="primary"
                size="lg"
                block
                type="submit"
                loading={busy}
                iconRight={<ArrowRight size={17} />}
              >
                {busy ? "正在进入…" : mode === "register" ? "注册并进入空间" : "进入教练工作台"}
              </Button>
            </form>

            <div className="flex items-center justify-between text-[12.5px] text-ink-3 pt-1">
              <Link to="/account-action" className="hover:text-coral-600 transition-colors">
                忘记密码？
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMode(mode === "login" ? "register" : "login");
                  setError("");
                }}
                className="font-medium text-ink-2 hover:text-coral-600 transition-colors"
              >
                {mode === "login" ? "还没有账号？立即创建" : "已有账号？返回登录"}
              </button>
            </div>

            <div className="rounded-2xl bg-cream/80 border border-line px-4 py-3 text-[12px] text-ink-2 space-y-1">
              <div className="font-semibold text-ink flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-mint-600 shrink-0" />
                快速体验说明
              </div>
              <p className="text-ink-3 leading-relaxed">
                进入首页后点击「一键加载体验示例」，无需配置任何外部密钥即可预览完整的六维雷达、趋势折线与三轮复盘报告。
                {import.meta.env.DEV && "（本地开发预置账号：candidate@interviewos.dev / Candidate123!）"}
              </p>
            </div>
          </Card>
        </section>
      </main>

      {/* Footer */}
      <footer className="max-w-[1140px] w-full mx-auto pt-4 border-t border-line/70 flex flex-col sm:flex-row items-center justify-between gap-2 text-[12px] text-ink-3">
        <span>澄镜 ChengJing · AI 面试成长教练</span>
        <span>模拟练习专用 · 摄像头仅本机镜像显示，不上传、不参与能力评分</span>
      </footer>
    </div>
  );
}
