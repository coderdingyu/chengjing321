import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Download,
  KeyRound,
  LogOut,
  MailCheck,
  ShieldCheck,
} from "lucide-react";
import { api, clearToken } from "../api";
import { AvatarMark, BrandMark, Button, Card, Eyebrow, Field, Input, Meter, Tag } from "../ui/core";
import { useToast } from "../ui/overlays";
import { usePageTitle } from "./shared";

type Account = {
  email: string;
  displayName: string;
  emailVerified: boolean;
  mailConfigured: boolean;
  createdAt: string;
};

export function AccountPage() {
  usePageTitle("账号与数据");
  const toast = useToast();
  const [account, setAccount] = useState<Account | null>(null);
  const [name, setName] = useState("");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [erasePassword, setErasePassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [eraseOpen, setEraseOpen] = useState(false);
  const [eraseText, setEraseText] = useState("");
  const [usage, setUsage] = useState<{ used: number; limit: number } | null>(null);

  useEffect(() => {
    api<Account>("/account")
      .then((value) => {
        setAccount(value);
        setName(value.displayName);
      })
      .catch((problem) => setError((problem as Error).message));
    api<{ used: number; limit: number }>("/coach/usage")
      .then(setUsage)
      .catch(() => undefined);
  }, []);

  async function action(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function relogin() {
    clearToken();
    sessionStorage.clear();
    location.assign("/login");
  }

  async function download() {
    const result = await api("/account/export");
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `澄镜-个人数据-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.push("个人训练数据已导出为 JSON 文件。");
  }

  const quotaPct = usage ? Math.min(100, (usage.used / Math.max(usage.limit, 1)) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <Eyebrow>PROFILE, QUOTA & DATA OWNERSHIP</Eyebrow>
          <h1 className="mt-2 text-[28px] sm:text-[32px] font-semibold tracking-tight text-ink">
            账号与数据管理
          </h1>
          <p className="mt-1.5 text-[14.5px] text-ink-2 max-w-[600px] leading-relaxed">
            管理你的个人称呼、今日 AI 额度、登录安全与训练记录完整导出。你的所有经历数据随时可带走或彻底清除。
          </p>
        </div>

        <Link
          to="/settings"
          className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full bg-surface border border-line shadow-soft text-[13px] font-medium text-ink-2 hover:text-coral-600 transition-colors"
        >
          模型与语音设置 <ArrowRight size={14} />
        </Link>
      </header>

      {error && <p className="os-inline-error">{error}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Profile Card */}
        <Card className="!p-6 space-y-4">
          <div className="flex items-center gap-3.5">
            <AvatarMark name={account?.displayName || "你"} size="lg" />
            <div className="min-w-0">
              <div className="text-[18px] font-semibold text-ink truncate">
                {account?.displayName || "读取中…"}
              </div>
              <div className="text-[13px] text-ink-3 truncate">{account?.email || "—"}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Tag tone={account?.emailVerified ? "mint" : "butter"}>
              {account?.emailVerified ? "邮箱已验证" : "邮箱待验证"}
            </Tag>
            <Tag plain>
              {account?.createdAt
                ? `加入于 ${new Date(account.createdAt).toLocaleDateString("zh-CN")}`
                : "个人训练空间"}
            </Tag>
          </div>

          <Field label="教练对你的称呼" hint="显示在首页问候与侧栏">
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              placeholder="输入你的昵称或姓名"
            />
          </Field>

          <div className="flex items-center gap-2.5 flex-wrap pt-1">
            <Button
              variant="primary"
              size="sm"
              disabled={busy || !name.trim()}
              loading={busy}
              onClick={() =>
                void action(async () => {
                  const updated = await api<Account>("/account", {
                    method: "PUT",
                    body: JSON.stringify({ displayName: name }),
                  });
                  setAccount(updated);
                  window.dispatchEvent(
                    new CustomEvent("account-profile-changed", {
                      detail: { displayName: updated.displayName },
                    }),
                  );
                  toast.push("称呼已更新。");
                })
              }
            >
              保存个人资料
            </Button>

            <Button
              size="sm"
              variant="outline"
              disabled={busy || account?.emailVerified || !account?.mailConfigured}
              icon={<MailCheck size={14} />}
              onClick={() =>
                void action(async () => {
                  await api("/account/verification", { method: "POST" });
                  toast.push("验证邮件已发送，请查收邮箱。");
                })
              }
            >
              发送验证邮件
            </Button>
          </div>

          {!account?.mailConfigured && (
            <p className="text-[12px] text-ink-3 leading-relaxed">
              当前环境未配置外部 SMTP 邮件服务；账号资料修改、密码更新与数据导出均可正常使用。
            </p>
          )}
        </Card>

        {/* Daily AI Quota & Session Security */}
        <Card className="!p-6 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-mint-50 text-mint-600 grid place-items-center">
                  <ShieldCheck size={18} />
                </span>
                <div>
                  <h2 className="text-[17px] font-semibold text-ink">今日 AI 任务额度</h2>
                  <p className="text-[12px] text-ink-3">按 UTC 零点自动重置</p>
                </div>
              </div>
              <Tag tone={quotaPct >= 90 ? "coral" : "mint"} plain>
                剩余 {usage ? Math.max(0, usage.limit - usage.used) : "—"} 次
              </Tag>
            </div>

            <div className="rounded-2xl bg-cream/70 border border-line p-4 space-y-2.5">
              <div className="flex items-baseline justify-between">
                <span className="num text-[28px] font-semibold text-ink leading-none">
                  {usage?.used ?? "—"}
                  <span className="text-[14px] font-normal text-ink-3 ml-1">
                    / {usage?.limit ?? "—"} 次后台 AI 评估任务
                  </span>
                </span>
                <span className="num text-[12px] font-semibold text-ink-3">
                  {Math.round(quotaPct)}%
                </span>
              </div>
              <Meter value={quotaPct} tone={quotaPct >= 85 ? "coral" : "mint"} />
              <p className="text-[12px] text-ink-3 leading-relaxed">
                用于防止异常高频调用消耗密钥额度；文字朗读试听与加载示例数据不扣减此额度。
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-line/70 flex-wrap">
            <span className="text-[12.5px] text-ink-3">需要让其他浏览器上的旧会话立即失效？</span>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              icon={<LogOut size={14} />}
              onClick={() =>
                void action(async () => {
                  await api("/account/logout-all", { method: "POST" });
                  relogin();
                })
              }
            >
              退出所有设备
            </Button>
          </div>
        </Card>

        {/* Password Change */}
        <Card className="!p-6 space-y-3.5">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-coral-50 text-coral-600 grid place-items-center">
              <KeyRound size={18} />
            </span>
            <div>
              <h2 className="text-[17px] font-semibold text-ink">修改登录密码</h2>
              <p className="text-[12px] text-ink-3">更新密码后会自动退出旧登录态</p>
            </div>
          </div>

          <Field label="当前密码">
            <Input
              type="password"
              autoComplete="current-password"
              maxLength={64}
              value={current}
              onChange={(event) => setCurrent(event.target.value)}
            />
          </Field>
          <Field label="新密码" hint="8 — 64 位字符">
            <Input
              type="password"
              autoComplete="new-password"
              maxLength={64}
              value={next}
              onChange={(event) => setNext(event.target.value)}
            />
          </Field>
          <Field label="确认新密码">
            <Input
              type="password"
              autoComplete="new-password"
              maxLength={64}
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
            />
            {confirm.length > 0 && next !== confirm && (
              <p className="mt-1 text-[12px] text-coral-600">两次输入的新密码不一致</p>
            )}
          </Field>

          <div className="pt-1">
            <Button
              size="sm"
              variant="primary"
              disabled={busy || !current || next.length < 8 || next !== confirm}
              onClick={() =>
                void action(async () => {
                  await api("/account/password", {
                    method: "POST",
                    body: JSON.stringify({ currentPassword: current, newPassword: next }),
                  });
                  relogin();
                })
              }
            >
              确认修改并重新登录
            </Button>
          </div>
        </Card>

        {/* Data Export & Danger Zone */}
        <div className="space-y-5 flex flex-col justify-between">
          <Card className="!p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 grid place-items-center">
                <Download size={18} />
              </span>
              <div>
                <h2 className="text-[17px] font-semibold text-ink">导出我的完整数据</h2>
                <p className="text-[12px] text-ink-3">包含深挖计划、经历素材、面试记录与异议存档</p>
              </div>
            </div>

            <p className="text-[13px] text-ink-2 leading-relaxed">
              一键下载结构化 JSON 归档副本（不含任何加密模型密钥），方便个人备份或迁移。
            </p>

            <div>
              <Button
                size="sm"
                variant="sky"
                disabled={busy}
                icon={<Download size={14} />}
                onClick={() => void action(download)}
              >
                下载 JSON 数据包
              </Button>
            </div>
          </Card>

          <Card className="!p-6 border-coral-200/80 space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-coral-50 text-coral-600 grid place-items-center">
                <AlertTriangle size={18} />
              </span>
              <div>
                <h2 className="text-[17px] font-semibold text-ink">注销并彻底删除账号</h2>
                <p className="text-[12px] text-ink-3">不可逆清除本账号全部训练与简历数据</p>
              </div>
            </div>

            {eraseOpen ? (
              <div className="space-y-3 pt-1">
                <Field label="验证当前密码">
                  <Input
                    type="password"
                    maxLength={64}
                    value={erasePassword}
                    onChange={(event) => setErasePassword(event.target.value)}
                  />
                </Field>
                <Field label="输入「注销我的账号」确认">
                  <Input
                    value={eraseText}
                    onChange={(event) => setEraseText(event.target.value)}
                    placeholder="注销我的账号"
                  />
                </Field>
                <div className="flex items-center gap-2">
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={busy || eraseText !== "注销我的账号" || !erasePassword}
                    onClick={() =>
                      void action(async () => {
                        await api("/account", {
                          method: "DELETE",
                          body: JSON.stringify({ currentPassword: erasePassword }),
                        });
                        relogin();
                      })
                    }
                  >
                    永久注销并清除数据
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setEraseOpen(false);
                      setErasePassword("");
                      setEraseText("");
                    }}
                  >
                    取消
                  </Button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setEraseOpen(true)}
                className="text-[13px] font-semibold text-coral-600 hover:underline"
              >
                展开账号注销确认 →
              </button>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

export function AccountActionPage() {
  usePageTitle("账号安全验证");
  const navigate = useNavigate();
  const [params] = useState(() => new URLSearchParams(location.hash.slice(1)));
  const purpose = params.get("purpose") || "RESET";
  const linkToken = params.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (linkToken) history.replaceState(null, "", location.pathname);
  }, [linkToken]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (linkToken) {
        await api("/auth/account-action", {
          method: "POST",
          body: JSON.stringify({ token: linkToken, purpose, newPassword: password }),
        });
        if (purpose === "RESET") clearToken();
        setMessage(purpose === "RESET" ? "新密码已生效，请返回登录。" : "邮箱验证已完成。");
      } else {
        const result = await api<{ message: string }>("/auth/forgot-password", {
          method: "POST",
          body: JSON.stringify({ email }),
        });
        setMessage(result.message);
      }
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10 gap-6">
      <Link to="/" className="flex items-center gap-2.5">
        <BrandMark size={38} />
        <div className="leading-tight">
          <div className="font-semibold text-[18px] tracking-tight text-ink">澄镜</div>
          <div className="text-[11.5px] text-ink-3">AI 面试成长教练</div>
        </div>
      </Link>

      <Card raised className="w-full max-w-[440px] !rounded-xl4 !p-6 sm:!p-8 space-y-4">
        <Eyebrow>ACCOUNT SECURITY</Eyebrow>
        <h1 className="text-[22px] font-semibold text-ink">
          {linkToken ? (purpose === "VERIFY" ? "确认验证邮箱" : "设置新登录密码") : "找回密码"}
        </h1>
        <p className="text-[13.5px] text-ink-2 leading-relaxed">
          {linkToken
            ? "这是一次性安全验证链接，提交后立即失效。"
            : "输入你的注册邮箱，若已配置邮件服务将发送一次性重设链接。"}
        </p>

        <form onSubmit={submit} className="space-y-4">
          {!linkToken ? (
            <Field label="注册邮箱">
              <Input
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
              />
            </Field>
          ) : purpose === "RESET" ? (
            <>
              <Field label="新密码" hint="至少 8 位">
                <Input
                  type="password"
                  required
                  minLength={8}
                  maxLength={64}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </Field>
              <Field label="再次确认新密码">
                <Input
                  type="password"
                  required
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                />
              </Field>
            </>
          ) : (
            <p className="text-[13px] text-ink-3">点击下方确认按钮即可完成邮箱验证。</p>
          )}

          {error && <p className="os-inline-error">{error}</p>}
          {message ? (
            <p className="os-inline-success">{message}</p>
          ) : (
            <Button
              variant="primary"
              size="lg"
              block
              type="submit"
              loading={busy}
              disabled={
                !!linkToken && purpose === "RESET" && (password.length < 8 || password !== confirm)
              }
            >
              {busy ? "正在处理…" : linkToken ? "确认提交" : "发送重设链接"}
            </Button>
          )}
        </form>

        <div className="flex items-center justify-between text-[13px] text-ink-3 pt-2 border-t border-line/70">
          <Link to="/login" className="font-medium text-coral-600 hover:underline">
            ← 返回登录页
          </Link>
          <button type="button" onClick={() => navigate("/login")} className="hover:text-ink">
            关闭
          </button>
        </div>
      </Card>
    </div>
  );
}
