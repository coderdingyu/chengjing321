import {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
  useId,
  useState,
} from "react";
import { clsx } from "clsx";
import { ChevronDown, Plus, Sparkles } from "lucide-react";

export const cx = clsx;

/* ------------------------------------------------------------------ */
/* Brand Emblem (Warm Coach coral mirror-ring logo)                    */
/* ------------------------------------------------------------------ */
export function BrandMark({
  size = 36,
  className,
}: {
  size?: number;
  className?: string;
}) {
  const gradId = `cj-brand-${useId().replace(/:/g, "")}`;
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={cx("shrink-0", className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFB596" />
          <stop offset="100%" stopColor="#FF6A45" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="10" fill={`url(#${gradId})`} />
      <circle cx="16" cy="16.5" r="7.5" fill="none" stroke="#ffffff" strokeWidth="2.4" />
      <circle cx="19.2" cy="13.2" r="2.3" fill="#ffffff" />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Button                                                              */
/* ------------------------------------------------------------------ */
export type ButtonVariant =
  | "primary"
  | "accent"
  | "outline"
  | "ghost"
  | "danger"
  | "ink"
  | "soft"
  | "mint"
  | "sky";
export type ButtonSize = "sm" | "md" | "lg";

export function Button({
  variant = "outline",
  size = "md",
  block,
  loading,
  icon,
  iconRight,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  loading?: boolean;
  icon?: ReactNode;
  iconRight?: ReactNode;
}) {
  return (
    <button
      className={cx(
        "os-btn",
        `os-btn--${variant}`,
        size !== "md" && `os-btn--${size}`,
        block && "os-btn--block",
        className,
      )}
      {...rest}
      disabled={rest.disabled || loading}
    >
      {loading ? <i className="os-btn__spinner" aria-hidden /> : icon}
      {children}
      {!loading && iconRight}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Tag / labels                                                        */
/* ------------------------------------------------------------------ */
export type TagTone =
  | "accent"
  | "jade"
  | "gold"
  | "danger"
  | "solid"
  | "coral"
  | "mint"
  | "sky"
  | "butter";

export function Tag({
  children,
  tone,
  plain,
  className,
}: {
  children: ReactNode;
  tone?: TagTone;
  plain?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "os-tag",
        tone && `os-tag--${tone}`,
        plain && "os-tag--plain",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Eyebrow({
  children,
  plain,
  className,
}: {
  children: ReactNode;
  plain?: boolean;
  className?: string;
}) {
  return (
    <span className={cx("os-eyebrow", plain && "os-eyebrow--plain", className)}>
      {children}
    </span>
  );
}

export function SectionHead({
  eyebrow,
  title,
  description,
  action,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cx("os-section-head", className)}>
      <div className="os-section-head__copy">
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        <h2 className="os-section-head__title">{title}</h2>
        {description && <p className="os-section-head__desc">{description}</p>}
      </div>
      {action && <div className="os-section-head__action">{action}</div>}
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Card                                                                */
/* ------------------------------------------------------------------ */
export function Card({
  children,
  interactive,
  flat,
  raised,
  pad = true,
  tone,
  className,
  ...rest
}: {
  children: ReactNode;
  interactive?: boolean;
  flat?: boolean;
  raised?: boolean;
  pad?: boolean;
  tone?: "ink" | "accent" | "warm" | "mint" | "sky" | "butter";
  className?: string;
} & HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cx(
        "os-card",
        interactive && "os-card--interactive",
        flat && "os-card--flat",
        raised && "os-card--raised",
        pad && "os-card--pad",
        tone && `os-card--${tone}`,
        className,
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Form                                                                */
/* ------------------------------------------------------------------ */
export function Field({
  label,
  hint,
  children,
  className,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cx("os-field", className)}>
      {(label || hint) && (
        <span className="os-field__label">
          <span>{label}</span>
          {hint && <span className="os-field__hint">{hint}</span>}
        </span>
      )}
      {children}
    </label>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx("os-input", className)} {...rest} />;
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx("os-textarea", className)} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx("os-select", className)} {...rest}>
      {children}
    </select>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <label className="os-switch" htmlFor={id} aria-disabled={disabled}>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="os-switch__track" aria-hidden />
      <span>
        <span style={{ display: "block", color: "var(--ink)", fontWeight: 500 }}>{label}</span>
        {description && (
          <span style={{ display: "block", fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
            {description}
          </span>
        )}
      </span>
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Segmented / Tabs                                                    */
/* ------------------------------------------------------------------ */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: ReactNode; hint?: ReactNode }[];
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div className={cx("os-segmented", className)} role="group" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.hint && <small>{option.hint}</small>}
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: ReactNode }[];
  ariaLabel?: string;
}) {
  return (
    <div className="os-tabs" role="group" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Progress                                                            */
/* ------------------------------------------------------------------ */
export function ProgressRing({
  value,
  size = 92,
  stroke = 6,
  label,
  display,
  className,
}: {
  value: number;
  size?: number;
  stroke?: number;
  label?: ReactNode;
  display?: ReactNode;
  className?: string;
}) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className={cx("os-ring", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden>
        <circle
          className="os-ring__track"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
        />
        <circle
          className="os-ring__value"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeDasharray={circumference}
          strokeDashoffset={circumference - (clamped / 100) * circumference}
        />
      </svg>
      <span className="os-ring__center">
        <strong className="num">{display ?? Math.round(clamped)}</strong>
        {label && <small>{label}</small>}
      </span>
    </div>
  );
}

export function Meter({
  value,
  tone,
  label,
  right,
  className,
}: {
  value: number;
  tone?: "jade" | "coral" | "mint" | "sky" | "butter";
  label?: ReactNode;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("os-meter-row", className)}>
      {(label || right) && (
        <div className="os-meter-row__head">
          <span>{label}</span>
          <span className="num">{right}</span>
        </div>
      )}
      <div className={cx("os-meter", tone && tone !== "coral" && `os-meter--${tone}`)}>
        <i style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sparkline                                                           */
/* ------------------------------------------------------------------ */
export function Sparkline({
  values,
  width = 160,
  height = 44,
  className,
}: {
  values: number[];
  width?: number;
  height?: number;
  className?: string;
}) {
  const safeValues = values.length ? values : [0];
  const max = Math.max(...safeValues, 1);
  const step = safeValues.length > 1 ? width / (safeValues.length - 1) : width;
  const points = safeValues
    .map((v, i) => `${i * step},${height - (v / max) * (height - 8) - 4}`)
    .join(" ");
  const area = `0,${height} ${points} ${width},${height}`;
  return (
    <svg
      className={cx("os-sparkline", className)}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      aria-hidden
    >
      <polygon points={area} fill="var(--accent-wash)" />
      <polyline
        points={points}
        fill="none"
        stroke="var(--coral)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Stat({
  value,
  label,
  suffix,
  className,
}: {
  value: ReactNode;
  label: ReactNode;
  suffix?: string;
  className?: string;
}) {
  return (
    <div className={cx("os-stat", className)}>
      <span className="os-stat__value num">
        {value}
        {suffix && <span>{suffix}</span>}
      </span>
      <span className="os-stat__label">{label}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Avatar mark                                                         */
/* ------------------------------------------------------------------ */
export function AvatarMark({
  name,
  size,
  className,
}: {
  name: string;
  size?: "lg";
  className?: string;
}) {
  return (
    <span className={cx("os-avatar", size === "lg" && "os-avatar--lg", className)}>
      {(name || "你").slice(0, 1)}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Empty state / skeleton                                              */
/* ------------------------------------------------------------------ */
export function EmptyState({
  title,
  children,
  action,
  mark,
}: {
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  mark?: ReactNode;
}) {
  return (
    <div className="os-empty">
      <span className="os-empty__mark">{mark ?? <Sparkles size={22} />}</span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Skeleton({
  height = 16,
  width = "100%",
  className,
}: {
  height?: number;
  width?: number | string;
  className?: string;
}) {
  return <div className={cx("os-skeleton", className)} style={{ height, width }} aria-hidden />;
}

/* ------------------------------------------------------------------ */
/* Accordion                                                           */
/* ------------------------------------------------------------------ */
export function Accordion({
  items,
  defaultOpen = 0,
}: {
  items: { title: ReactNode; content: ReactNode; meta?: ReactNode }[];
  defaultOpen?: number | null;
}) {
  const [open, setOpen] = useState<number | null>(defaultOpen);
  return (
    <div className="os-accordion">
      {items.map((item, index) => {
        const expanded = open === index;
        return (
          <div className="os-accordion__item" key={index}>
            <button
              type="button"
              className="os-accordion__trigger"
              aria-expanded={expanded}
              onClick={() => setOpen(expanded ? null : index)}
            >
              <span>{item.title}</span>
              <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
                {item.meta}
                <Plus size={16} />
              </span>
            </button>
            <div
              className="os-accordion__panel"
              style={{
                display: "grid",
                gridTemplateRows: expanded ? "1fr" : "0fr",
                transition: "grid-template-rows 280ms var(--ease-out)",
              }}
            >
              <div style={{ overflow: "hidden" }}>
                <div className="os-accordion__inner">{item.content}</div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tooltip                                                             */
/* ------------------------------------------------------------------ */
export function Tooltip({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <span className="os-tooltip">
      {children}
      <span className="os-tooltip__bubble" role="tooltip">
        {label}
      </span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Small selectable chip                                               */
/* ------------------------------------------------------------------ */
export function Chip({
  active,
  children,
  onClick,
  className,
}: {
  active?: boolean;
  children: ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={cx("os-chip", active && "is-active", className)}
      aria-pressed={active}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function Chevron({ open }: { open: boolean }) {
  return (
    <ChevronDown
      size={15}
      style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform .22s ease" }}
    />
  );
}
