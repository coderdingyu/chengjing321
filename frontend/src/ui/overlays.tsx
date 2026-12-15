import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Search, X } from "lucide-react";
import { createPortal } from "react-dom";
import { clsx } from "clsx";

/* ------------------------------------------------------------------ */
/* Preferences (C · warm light + D · warm-dark night)                  */
/* ------------------------------------------------------------------ */
export type Theme = "warm" | "warm-dark" | "paper" | "ink";
export type ActiveTheme = "warm" | "warm-dark";

function normalizeTheme(raw: string | null | undefined): ActiveTheme {
  if (raw === "warm-dark" || raw === "ink") return "warm-dark";
  return "warm";
}

type PreferenceState = {
  theme: Theme;
  isDark: boolean;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  motion: boolean;
  setMotion: (value: boolean) => void;
  reduced: boolean;
};

const PreferenceContext = createContext<PreferenceState | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeRaw] = useState<ActiveTheme>(() => {
    try {
      const stored = localStorage.getItem("chengjing.theme");
      const migrated = normalizeTheme(stored);
      if (stored !== migrated) {
        localStorage.setItem("chengjing.theme", migrated);
      }
      return migrated;
    } catch {
      return "warm";
    }
  });

  const [motionOn, setMotionState] = useState(() => {
    try {
      return localStorage.getItem("chengjing.motion") !== "off";
    } catch {
      return true;
    }
  });

  const [reduced, setReduced] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setReduced(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", theme === "warm-dark" ? "#171311" : "#FFF8F1");
    }
    try {
      localStorage.setItem("chengjing.theme", theme);
    } catch {
      /* noop */
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.motion = motionOn ? "on" : "off";
    try {
      localStorage.setItem("chengjing.motion", motionOn ? "on" : "off");
    } catch {
      /* noop */
    }
  }, [motionOn]);

  const setTheme = useCallback((next: Theme) => {
    setThemeRaw(normalizeTheme(next));
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeRaw((current) => (current === "warm-dark" ? "warm" : "warm-dark"));
  }, []);

  const value = useMemo<PreferenceState>(
    () => ({
      theme,
      isDark: theme === "warm-dark",
      setTheme,
      toggleTheme,
      motion: motionOn && !reduced,
      setMotion: setMotionState,
      reduced,
    }),
    [theme, setTheme, toggleTheme, motionOn, reduced],
  );

  return <PreferenceContext.Provider value={value}>{children}</PreferenceContext.Provider>;
}

export function usePreferences() {
  const context = useContext(PreferenceContext);
  if (!context) throw new Error("usePreferences must be used inside PreferencesProvider");
  return context;
}

/* ------------------------------------------------------------------ */
/* Toasts                                                              */
/* ------------------------------------------------------------------ */
export type ToastTone = "default" | "error" | "info";
type ToastItem = { id: number; text: ReactNode; tone: ToastTone };
type ToastState = { push: (text: ReactNode, tone?: ToastTone) => void };

const ToastContext = createContext<ToastState | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((text: ReactNode, tone: ToastTone = "default") => {
    const id = Date.now() + Math.random();
    setItems((current) => [...current, { id, text, tone }]);
    window.setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), 3800);
  }, []);
  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      {createPortal(
        <div className="os-toasts" aria-live="polite">
          <AnimatePresence>
            {items.map((item) => (
              <motion.div
                key={item.id}
                className={clsx(
                  "os-toast",
                  item.tone === "error" && "os-toast--error",
                  item.tone === "info" && "os-toast--info",
                )}
                initial={{ opacity: 0, y: 14, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                transition={{ duration: 0.22, ease: [0.2, 0.75, 0.2, 1] }}
              >
                <i className="os-toast__dot" />
                <div>{item.text}</div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) return { push: () => undefined };
  return context;
}

/* ------------------------------------------------------------------ */
/* Modal                                                               */
/* ------------------------------------------------------------------ */
export function Modal({
  open,
  onClose,
  title,
  children,
  width,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  width?: number;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="os-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <motion.div
            className="os-modal"
            role="dialog"
            aria-modal="true"
            style={{ width: width ? `min(${width}px, 100%)` : undefined }}
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.24, ease: [0.2, 0.75, 0.2, 1] }}
          >
            <div className="os-modal__head">
              {title && <h2>{title}</h2>}
              <button className="os-btn os-btn--ghost os-btn--icon" onClick={onClose} aria-label="关闭">
                <X size={18} />
              </button>
            </div>
            {children}
            {footer && <div className="os-modal__foot">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* ------------------------------------------------------------------ */
/* Drawer                                                              */
/* ------------------------------------------------------------------ */
export function Drawer({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="os-overlay"
            style={{ padding: 0, placeItems: "stretch" }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) onClose();
            }}
          />
          <motion.aside
            className="os-drawer"
            role="dialog"
            aria-modal="true"
            initial={{ x: "105%" }}
            animate={{ x: 0 }}
            exit={{ x: "105%" }}
            transition={{ duration: 0.3, ease: [0.2, 0.75, 0.2, 1] }}
          >
            <div className="os-modal__head">
              {title && <h2>{title}</h2>}
              <button className="os-btn os-btn--ghost os-btn--icon" onClick={onClose} aria-label="关闭">
                <X size={18} />
              </button>
            </div>
            {children}
          </motion.aside>
        </>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* ------------------------------------------------------------------ */
/* Command palette                                                     */
/* ------------------------------------------------------------------ */
export type CommandItem = {
  id: string;
  label: string;
  hint?: string;
  group?: string;
  icon?: ReactNode;
  run: () => void;
};

export function CommandPalette({
  open,
  onClose,
  items,
  placeholder = "搜索页面、练习或快捷动作…",
}: {
  open: boolean;
  onClose: () => void;
  items: CommandItem[];
  placeholder?: string;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) =>
      `${item.label} ${item.hint ?? ""} ${item.group ?? ""}`.toLowerCase().includes(q),
    );
  }, [items, query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActive(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActive((value) => Math.min(value + 1, Math.max(filtered.length - 1, 0)));
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActive((value) => Math.max(value - 1, 0));
      }
      if (event.key === "Enter" && filtered[active]) {
        event.preventDefault();
        filtered[active].run();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, filtered, active, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="os-command-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <motion.div
            className="os-command"
            role="dialog"
            aria-modal="true"
            aria-label="命令面板"
            initial={{ opacity: 0, y: -14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ duration: 0.22, ease: [0.2, 0.75, 0.2, 1] }}
          >
            <div className="os-command__search">
              <Search size={18} />
              <input
                autoFocus
                className="os-command__input"
                value={query}
                placeholder={placeholder}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActive(0);
                }}
              />
              <span className="os-kbd">ESC</span>
            </div>
            <div className="os-command__list">
              {filtered.map((item, index) => (
                <div key={item.id}>
                  {item.group && item.group !== filtered[index - 1]?.group && (
                    <div className="os-command__group">{item.group}</div>
                  )}
                  <button
                    type="button"
                    className="os-command__item"
                    data-active={index === active}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => {
                      item.run();
                      onClose();
                    }}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                    {item.hint && <small>{item.hint}</small>}
                  </button>
                </div>
              ))}
              {!filtered.length && <div className="os-command__group">没有找到匹配的页面或动作</div>}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
