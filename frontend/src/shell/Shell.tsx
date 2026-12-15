import { useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import {
  AudioLines,
  CalendarCheck,
  Clock3,
  Command,
  LayoutDashboard,
  Library,
  LogOut,
  type LucideIcon,
  Map as MapIcon,
  Menu,
  Moon,
  Palette,
  Puzzle,
  RefreshCw,
  Ruler,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Sprout,
  Sun,
  UserRound,
  X,
} from "lucide-react";
import { api } from "../api";
import { AvatarMark, BrandMark, cx } from "../ui/core";
import { CommandPalette, usePreferences } from "../ui/overlays";
import { PageTransition, ScrollProgress } from "../ui/motion";
import type { Engine } from "../coach/types";
import "./shell.css";

type NavEntry = {
  to: string;
  label: string;
  icon: LucideIcon;
  badge?: string;
  badgeTone?: "coral" | "sky" | "neutral";
  matchPrefixes?: string[];
};

type NavGroup = {
  id: string;
  label: string;
  items: NavEntry[];
};

export const NAV: NavGroup[] = [
  {
    id: "today",
    label: "今日",
    items: [{ to: "/", label: "首页", icon: LayoutDashboard }],
  },
  {
    id: "interview",
    label: "面试",
    items: [
      {
        to: "/immersive",
        label: "沉浸面试",
        icon: AudioLines,
        badge: "三轮",
        badgeTone: "coral",
        matchPrefixes: ["/simulation"],
      },
      { to: "/scenarios", label: "情境挑战", icon: Puzzle, matchPrefixes: ["/practice/"] },
    ],
  },
  {
    id: "prepare",
    label: "准备",
    items: [
      { to: "/map", label: "简历深挖地图", icon: MapIcon },
      { to: "/stories", label: "经历素材库", icon: Library },
    ],
  },
  {
    id: "growth",
    label: "成长",
    items: [
      { to: "/history", label: "练习记录", icon: Clock3, matchPrefixes: ["/review/", "/growth"] },
      { to: "/rehearsal", label: "复习清单", icon: CalendarCheck },
    ],
  },
];

const providerName = (provider?: string) =>
  provider === "stepfun"
    ? "阶跃 Step"
    : provider === "deepseek"
      ? "DeepSeek"
      : provider === "qwen" || provider === "qwen-live"
        ? "通义千问"
        : provider === "openai"
          ? "OpenAI"
          : provider === "custom"
            ? "自定义模型"
            : "AI 引擎";

function isEntryActive(pathname: string, entry: NavEntry): boolean {
  if (entry.to === "/") return pathname === "/";
  if (pathname === entry.to || pathname.startsWith(`${entry.to}/`)) return true;
  if (entry.matchPrefixes?.some((prefix) => pathname.startsWith(prefix))) return true;
  return false;
}

export function Shell({
  user,
  logout,
}: {
  user: { displayName: string; roles: string[]; email?: string };
  logout: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { isDark, toggleTheme, motion, setMotion, reduced } = usePreferences();
  const [engine, setEngine] = useState<Engine | null>(null);
  const [checkingEngine, setCheckingEngine] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const isImmersiveStage =
    /^\/immersive\/[^/]+/.test(location.pathname) && location.pathname !== "/immersive";
  const focusMode =
    isImmersiveStage ||
    (/^\/(simulation|practice)\/[^/]+/.test(location.pathname) &&
      location.pathname !== "/simulation");

  const refreshEngine = () => {
    setCheckingEngine(true);
    api<Engine>("/coach/ai/status")
      .then(setEngine)
      .catch(() => undefined)
      .finally(() => setCheckingEngine(false));
  };

  useEffect(() => {
    refreshEngine();
    window.addEventListener("model-settings-changed", refreshEngine);
    return () => window.removeEventListener("model-settings-changed", refreshEngine);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setUserMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [location.pathname]);

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const onChange = (e: MediaQueryListEvent) => {
      if (e.matches) setMobileOpen(false);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((value) => !value);
      } else if (event.key === "Escape") {
        setMobileOpen(false);
        setUserMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!userMenuOpen) return;
    const onOutside = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [userMenuOpen]);

  const commandItems = useMemo(
    () => [
      ...NAV.flatMap((group) =>
        group.items.map((item) => ({
          id: `nav-${item.to}`,
          label: item.label,
          hint: group.label,
          group: "页面导航",
          icon: <item.icon size={16} />,
          run: () => navigate(item.to),
        })),
      ),
      {
        id: "nav-growth",
        label: "成长分析与节点进度",
        hint: "成长",
        group: "页面导航",
        icon: <Sprout size={16} />,
        run: () => navigate("/growth"),
      },
      {
        id: "nav-calibration",
        label: "评分标准与异议记录",
        hint: "评分说明",
        group: "页面导航",
        icon: <Ruler size={16} />,
        run: () => navigate("/calibration"),
      },
      {
        id: "new-interview",
        label: "开始一场沉浸面试",
        hint: "三轮语音",
        group: "快捷动作",
        icon: <Sparkles size={16} />,
        run: () => navigate("/immersive"),
      },
      {
        id: "settings",
        label: "模型与语音设置",
        hint: "配置密钥",
        group: "快捷动作",
        icon: <SlidersHorizontal size={16} />,
        run: () => navigate("/settings"),
      },
      {
        id: "account",
        label: "账号与数据管理",
        hint: "个人空间",
        group: "快捷动作",
        icon: <UserRound size={16} />,
        run: () => navigate("/account"),
      },
      {
        id: "theme",
        label: isDark ? "切换到温暖浅色主题" : "切换到温暖夜色主题",
        hint: isDark ? "浅色" : "深色",
        group: "外观偏好",
        icon: isDark ? <Sun size={16} /> : <Moon size={16} />,
        run: toggleTheme,
      },
      {
        id: "motion",
        label: motion ? "关闭界面过渡动效" : "开启界面过渡动效",
        hint: "动效",
        group: "外观偏好",
        icon: <Palette size={16} />,
        run: () => setMotion(!motion),
      },
      {
        id: "logout",
        label: "退出当前账号",
        hint: "退出",
        group: "账户",
        icon: <LogOut size={16} />,
        run: logout,
      },
    ],
    [navigate, isDark, toggleTheme, motion, setMotion, logout],
  );

  const online = Boolean(engine?.configured);

  return (
    <div
      className={cx(
        "cj-shell",
        focusMode && "is-focus",
        isImmersiveStage && "is-immersive-stage",
      )}
    >
      <a className="os-skip" href="#main-content">
        跳到主要内容
      </a>
      <ScrollProgress />

      {/* Mobile Glass Topbar (390px+ responsive, hidden on desktop & stage mode) */}
      {!focusMode && (
        <header className="cj-mobile-bar lg:hidden" aria-label="移动端顶栏">
          <Link to="/" className="flex items-center gap-2.5 min-w-0" aria-label="澄镜 首页">
            <BrandMark size={32} />
            <span className="font-semibold text-[17px] tracking-tight text-ink truncate">
              澄镜
            </span>
          </Link>

          <div className="flex items-center gap-1.5 shrink-0">
            <Link
              to="/settings"
              className={cx(
                "inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full text-[12px] font-medium transition-colors",
                online ? "bg-mint-50 text-mint-700" : "bg-butter-50 text-butter-700",
              )}
            >
              <span
                className={cx(
                  "w-1.5 h-1.5 rounded-full",
                  online ? "bg-mint-500 pulse-dot" : "bg-butter-500",
                )}
              />
              {online ? "已连接" : "离线"}
            </Link>

            <button
              type="button"
              onClick={toggleTheme}
              className="cj-circle-btn"
              aria-label={isDark ? "切换为温暖浅色主题" : "切换为温暖夜色主题"}
              title={isDark ? "切换为温暖浅色主题" : "切换为温暖夜色主题"}
            >
              {isDark ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="cj-circle-btn"
              aria-label="打开命令面板"
            >
              <Search size={17} />
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="cj-circle-btn cj-circle-btn--menu"
              aria-label="打开主导航"
              aria-expanded={mobileOpen}
              aria-controls="cj-sidebar"
            >
              <Menu size={19} />
            </button>
          </div>
        </header>
      )}

      <div className={cx("cj-layout", !focusMode && "lg:flex")}>
        {/* Floating Rounded-28px Sidebar Card */}
        <aside
          id="cj-sidebar"
          className={cx(
            "cj-sidebar",
            mobileOpen && "is-open",
            focusMode && !mobileOpen && "is-stage-hidden",
          )}
          aria-label="主导航"
        >
          <div className="cj-sidebar__card">
            {/* Brand Header */}
            <div className="flex items-center justify-between px-5 pt-5 pb-3">
              <Link to="/" className="flex items-center gap-2.5 min-w-0 group" aria-label="澄镜 首页">
                <BrandMark
                  size={36}
                  className="transition-transform duration-200 group-hover:scale-105"
                />
                <div className="leading-tight min-w-0">
                  <div className="font-semibold text-[17px] tracking-tight text-ink">澄镜</div>
                  <div className="text-[11px] text-ink-3 tracking-wide truncate">
                    AI 面试成长教练
                  </div>
                </div>
              </Link>

              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="lg:hidden w-9 h-9 rounded-full grid place-items-center text-ink-2 hover:bg-cream-100 transition-colors"
                aria-label="关闭导航"
              >
                <X size={18} />
              </button>
            </div>

            {/* Grouped Navigation */}
            <nav className="flex-1 overflow-y-auto px-3 pb-3">
              {NAV.map((group, groupIndex) => (
                <div key={group.id}>
                  {groupIndex > 0 && <div className="cj-nav-group">{group.label}</div>}
                  <div className={cx(groupIndex === 0 ? "mt-1" : "space-y-0.5")}>
                    {group.items.map((item) => {
                      const active = isEntryActive(location.pathname, item);
                      const Icon = item.icon;
                      return (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          end={item.to === "/"}
                          className={cx("cj-nav-item", active && "is-active")}
                          aria-current={active ? "page" : undefined}
                        >
                          <Icon size={18} strokeWidth={active ? 2.1 : 1.85} />
                          <span className="truncate">{item.label}</span>
                          {item.badge && (
                            <span
                              className={cx(
                                "cj-nav-badge",
                                item.badgeTone === "coral" && "cj-nav-badge--coral",
                                item.badgeTone === "sky" && "cj-nav-badge--sky",
                              )}
                            >
                              {item.badge}
                            </span>
                          )}
                        </NavLink>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>

            {/* Sidebar Footer: Settings + Theme + Command + AI Status + User Card */}
            <div className="px-3 pb-3 pt-2.5 border-t border-line/80 space-y-2">
              <div className="flex items-center gap-1.5">
                <NavLink
                  to="/settings"
                  className={({ isActive }) =>
                    cx("cj-nav-item flex-1 min-w-0 !h-9 !px-2.5 !text-[13px]", isActive && "is-active")
                  }
                >
                  <SlidersHorizontal size={16} />
                  <span className="truncate">模型设置</span>
                </NavLink>

                <button
                  type="button"
                  onClick={() => setCommandOpen(true)}
                  className="cj-util-pill"
                  title="搜索或快速跳转 (⌘K / Ctrl+K)"
                  aria-label="打开命令面板"
                >
                  <Command size={12} />
                  <span>K</span>
                </button>

                <button
                  type="button"
                  onClick={toggleTheme}
                  className="cj-util-icon"
                  title={isDark ? "切换为温暖浅色主题" : "切换为温暖夜色主题"}
                  aria-label={isDark ? "切换为温暖浅色主题" : "切换为温暖夜色主题"}
                >
                  {isDark ? <Sun size={15} /> : <Moon size={15} />}
                </button>
              </div>

              {/* AI Connection Status Capsule */}
              <div
                className={cx(
                  "cj-ai-capsule",
                  online ? "cj-ai-capsule--online" : "cj-ai-capsule--offline",
                )}
              >
                <Link to="/settings" className="flex items-center gap-2.5 flex-1 min-w-0">
                  <span
                    className={cx(
                      "w-2.5 h-2.5 rounded-full shrink-0",
                      online ? "bg-mint-500 pulse-dot" : "bg-butter-400",
                    )}
                  />
                  <span className="min-w-0 leading-snug">
                    <span
                      className={cx(
                        "block text-[13px] font-semibold truncate",
                        online ? "text-mint-700" : "text-butter-700",
                      )}
                    >
                      {engine
                        ? online
                          ? `${providerName(engine.provider)} 已连接`
                          : "离线练习模式"
                        : "正在检测连接…"}
                    </span>
                    <span className="block text-[11px] text-ink-3 truncate">
                      {online
                        ? engine?.model
                          ? `实时语音与评分可用 · ${engine.model}`
                          : "实时语音与评分可用"
                        : "本地题库可用 · 点击配置模型"}
                    </span>
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={refreshEngine}
                  className="w-7 h-7 rounded-full grid place-items-center text-ink-3 hover:text-ink hover:bg-surface/60 transition-colors shrink-0"
                  title="刷新 AI 连接状态"
                  aria-label="刷新 AI 连接状态"
                >
                  <RefreshCw size={13} className={cx(checkingEngine && "animate-spin")} />
                </button>
              </div>

              {/* User Card & Popover Menu */}
              <div className="relative" ref={userMenuRef}>
                <div className="flex items-center gap-2.5 px-2 py-1.5 rounded-2xl hover:bg-cream-100 transition-colors">
                  <Link to="/account" className="flex items-center gap-2.5 flex-1 min-w-0">
                    <AvatarMark name={user.displayName} />
                    <div className="min-w-0 leading-tight">
                      <div className="text-[13px] font-semibold text-ink truncate">
                        {user.displayName}
                      </div>
                      <div className="text-[11px] text-ink-3 truncate">
                        {user.email || "求职成长空间"}
                      </div>
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setUserMenuOpen((v) => !v)}
                    className="w-8 h-8 rounded-full grid place-items-center text-ink-3 hover:text-ink hover:bg-surface transition-colors shrink-0"
                    aria-label="账号与偏好菜单"
                    aria-expanded={userMenuOpen}
                  >
                    <Settings2 size={16} />
                  </button>
                </div>

                {userMenuOpen && (
                  <div className="cj-user-pop" role="menu">
                    <div className="px-3 py-2 border-b border-line mb-1">
                      <div className="text-[13px] font-semibold text-ink truncate">
                        {user.displayName}
                      </div>
                      <div className="text-[11px] text-ink-3 truncate">
                        {user.email || "已登录"}
                      </div>
                    </div>
                    <Link
                      to="/account"
                      role="menuitem"
                      onClick={() => setUserMenuOpen(false)}
                    >
                      账号与数据
                    </Link>
                    <Link
                      to="/settings"
                      role="menuitem"
                      onClick={() => setUserMenuOpen(false)}
                    >
                      模型与语音
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        toggleTheme();
                        setUserMenuOpen(false);
                      }}
                    >
                      {isDark ? "切换为温暖浅色" : "切换为温暖夜色"}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      disabled={reduced}
                      onClick={() => setMotion(!motion)}
                    >
                      {reduced ? "跟随系统减少动效" : motion ? "界面动效：已开启" : "界面动效：已关闭"}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="cj-user-pop__danger"
                      onClick={() => {
                        setUserMenuOpen(false);
                        logout();
                      }}
                    >
                      退出登录
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </aside>

        {/* Mobile Drawer Backdrop Scrim */}
        <div
          className={cx("cj-scrim", mobileOpen && "is-open")}
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />

        {/* Main Workspace / Stage */}
        <div className="cj-main-col flex-1 min-w-0 flex flex-col">
          <main className="cj-main flex-1 min-w-0" id="main-content" tabIndex={-1}>
            <div className="cj-main__inner">
              <AnimatePresence mode="wait">
                <PageTransition key={location.pathname}>
                  <Outlet />
                </PageTransition>
              </AnimatePresence>
            </div>
          </main>

          {!focusMode && (
            <footer className="cj-footer">
              <div className="cj-footer__inner">
                <span>澄镜 ChengJing · 把真实经历，讲清楚。</span>
                <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span>录音与摄像仅在本机处理</span>
                  <span aria-hidden="true">·</span>
                  <Link to="/calibration" className="hover:text-coral-600 transition-colors">
                    评分说明
                  </Link>
                  <span aria-hidden="true">·</span>
                  <Link to="/account" className="hover:text-coral-600 transition-colors">
                    隐私与数据
                  </Link>
                </span>
              </div>
            </footer>
          )}
        </div>
      </div>

      <CommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} items={commandItems} />
    </div>
  );
}
