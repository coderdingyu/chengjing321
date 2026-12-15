import { useId, useMemo, useState } from "react";
import { clsx } from "clsx";

/* ------------------------------------------------------------------ */
/* Six-Dimension Capability Radar Chart (FR-ROUND-04 strict null rule) */
/* ------------------------------------------------------------------ */
export type RadarPoint = { label: string; score: number | null };

export function RadarChart({
  dimensions,
  baselineDimensions,
  baselineLabel = "首场基线",
  currentLabel = "当前最新",
  size = 380,
  max,
  onSelect,
  className,
}: {
  dimensions: RadarPoint[];
  baselineDimensions?: RadarPoint[];
  baselineLabel?: string;
  currentLabel?: string;
  size?: number;
  max?: number;
  onSelect?: (label: string) => void;
  className?: string;
}) {
  const id = useId().replace(/:/g, "");
  const [hovered, setHovered] = useState<number | null>(null);

  const maxScore = useMemo(() => {
    if (max != null && max > 0) return max;
    return dimensions.some((d) => d.score != null && d.score > 4) ? 100 : 4;
  }, [dimensions, max]);

  const padX = 36;
  const height = Math.round(size * 0.82);
  const cx = size / 2;
  const cy = height / 2;
  const radius = Math.min(size, height) * 0.32;
  const count = Math.max(dimensions.length, 3);

  const point = (index: number, ratio = 1): [number, number] => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
    return [cx + Math.cos(angle) * radius * ratio, cy + Math.sin(angle) * radius * ratio];
  };

  const complete = dimensions.length > 0 && dimensions.every((dimension) => dimension.score != null);

  const alignedBaseline = useMemo<Array<number | null>>(() => {
    if (!baselineDimensions?.length) return [];
    const byLabel = new Map(baselineDimensions.map((d) => [d.label, d.score]));
    return dimensions.map((d) => {
      const s = byLabel.get(d.label);
      return typeof s === "number" && Number.isFinite(s) ? s : null;
    });
  }, [baselineDimensions, dimensions]);

  const hasBaseline = alignedBaseline.some((s) => s != null);
  const baselineComplete =
    hasBaseline && alignedBaseline.length === dimensions.length && alignedBaseline.every((s) => s != null);

  const baselinePartialSegments = useMemo(() => {
    if (!hasBaseline || baselineComplete || alignedBaseline.length < 2) return [];
    const segs: string[] = [];
    for (let i = 0; i < alignedBaseline.length; i++) {
      const a = alignedBaseline[i];
      const b = alignedBaseline[(i + 1) % alignedBaseline.length];
      if (a != null && b != null) {
        const [x1, y1] = point(i, Math.max(0, Math.min(1, a / maxScore)));
        const [x2, y2] = point((i + 1) % alignedBaseline.length, Math.max(0, Math.min(1, b / maxScore)));
        segs.push(`M${x1.toFixed(1)},${y1.toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)}`);
      }
    }
    return segs;
  }, [hasBaseline, baselineComplete, alignedBaseline, maxScore, cx, cy, radius, count]);

  // FR-ROUND-04: absent evidence is an absent point, NEVER plotted at 0.
  const partialSegments = useMemo(() => {
    if (complete || dimensions.length < 2) return [];
    const segs: string[] = [];
    for (let i = 0; i < dimensions.length; i++) {
      const a = dimensions[i];
      const b = dimensions[(i + 1) % dimensions.length];
      if (a.score != null && b.score != null) {
        const [x1, y1] = point(i, Math.max(0, Math.min(1, a.score / maxScore)));
        const [x2, y2] = point((i + 1) % dimensions.length, Math.max(0, Math.min(1, b.score / maxScore)));
        segs.push(`M${x1.toFixed(1)},${y1.toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)}`);
      }
    }
    return segs;
  }, [complete, dimensions, maxScore, cx, cy, radius, count]);

  const coveredScores = dimensions.map((d) => d.score).filter((v): v is number => v != null);
  const highest = coveredScores.length >= 2 ? Math.max(...coveredScores) : null;
  const lowest = coveredScores.length >= 2 ? Math.min(...coveredScores) : null;
  const hasSpread = highest != null && lowest != null && highest !== lowest;

  const polygon = (ratio: number) =>
    dimensions
      .map((_, index) => {
        const [x, y] = point(index, ratio);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  const formatScore = (score: number) =>
    maxScore === 100 ? `${Math.round(score)}` : Number.isInteger(score) ? `${score}` : score.toFixed(1);

  return (
    <div className={clsx("relative", className)}>
      <svg
        className="os-radar"
        viewBox={`${-padX} 0 ${size + padX * 2} ${height}`}
        role="img"
        aria-label={dimensions
          .map((d) => `${d.label}：${d.score == null ? "未覆盖" : `${formatScore(d.score)}分`}`)
          .join("；")}
      >
        <defs>
          <radialGradient id={`radar-fill-${id}`} cx="50%" cy="50%" r="60%">
            <stop offset="0%" stopColor="var(--coral)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--coral)" stopOpacity="0.38" />
          </radialGradient>
        </defs>

        {[1, 0.75, 0.5, 0.25].map((ratio, ringIndex) => (
          <polygon
            key={ratio}
            points={polygon(ratio)}
            fill={ringIndex % 2 === 0 ? "var(--radar-ring-even)" : "var(--radar-ring-odd)"}
            stroke="var(--line)"
            strokeWidth="1"
          />
        ))}

        {dimensions.map((dimension, index) => {
          const [x, y] = point(index, 1);
          return (
            <line
              key={dimension.label}
              x1={cx}
              y1={cy}
              x2={x}
              y2={y}
              stroke="var(--line)"
              strokeDasharray={dimension.score == null ? "3 4" : "2 3"}
            />
          );
        })}

        {baselineComplete && (
          <polygon
            points={alignedBaseline
              .map((score, index) => {
                const ratio = Math.max(0, Math.min(1, score! / maxScore));
                const [x, y] = point(index, ratio);
                return `${x.toFixed(1)},${y.toFixed(1)}`;
              })
              .join(" ")}
            fill="var(--sky)"
            fillOpacity="0.10"
            stroke="var(--sky)"
            strokeWidth="1.6"
            strokeDasharray="4 3"
            strokeLinejoin="round"
          />
        )}

        {hasBaseline &&
          !baselineComplete &&
          baselinePartialSegments.map((d, idx) => (
            <path
              key={`base-seg-${idx}`}
              d={d}
              fill="none"
              stroke="var(--sky)"
              strokeWidth="1.6"
              strokeDasharray="4 3"
              strokeLinecap="round"
            />
          ))}

        {hasBaseline &&
          alignedBaseline.map((score, index) => {
            if (score == null) return null;
            const [bx, by] = point(index, Math.max(0, Math.min(1, score / maxScore)));
            return (
              <circle
                key={`base-dot-${index}`}
                cx={bx}
                cy={by}
                r="3"
                fill="var(--surface)"
                stroke="var(--sky)"
                strokeWidth="1.6"
              />
            );
          })}

        {complete && (
          <polygon
            points={dimensions
              .map((dimension, index) => {
                const ratio = Math.max(0, Math.min(1, dimension.score! / maxScore));
                const [x, y] = point(index, ratio);
                return `${x.toFixed(1)},${y.toFixed(1)}`;
              })
              .join(" ")}
            fill={`url(#radar-fill-${id})`}
            stroke="var(--coral)"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        )}

        {!complete &&
          partialSegments.map((d, idx) => (
            <path
              key={idx}
              d={d}
              fill="none"
              stroke="var(--coral)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          ))}

        {dimensions.map((dimension, index) => {
          const ratio = dimension.score != null ? Math.max(0, Math.min(1, dimension.score / maxScore)) : 1;
          const [x, y] = point(index, ratio);
          const [probeX, probeY] = point(index, 1);
          const isMiddle = Math.abs(probeX - cx) < 6;
          const labelRatio = isMiddle ? (probeY < cy ? 1.22 : 1.25) : 1.16;
          const [tx, ty] = point(index, labelRatio);
          const anchor = isMiddle ? "middle" : tx > cx ? "start" : "end";
          const isHigh = hasSpread && dimension.score === highest;
          const isLow = hasSpread && dimension.score === lowest;
          const isHover = hovered === index;

          const dotFill = isHigh
            ? "var(--mint)"
            : isLow
              ? "var(--coral)"
              : "var(--surface)";
          const scoreColor =
            dimension.score == null
              ? "var(--ink-3)"
              : isHigh
                ? "var(--mint-ink)"
                : isLow
                  ? "var(--coral-ink)"
                  : "var(--ink)";
          const scoreText =
            dimension.score == null
              ? "未覆盖"
              : maxScore === 100
                ? formatScore(dimension.score)
                : `${formatScore(dimension.score)}/4`;

          return (
            <g
              key={dimension.label}
              onClick={() => onSelect?.(dimension.label)}
              onMouseEnter={() => setHovered(index)}
              onMouseLeave={() => setHovered(null)}
              style={{ cursor: onSelect ? "pointer" : "default" }}
            >
              {dimension.score != null && (
                <>
                  {isHover && <circle cx={x} cy={y} r="9" fill="var(--coral)" opacity="0.18" />}
                  <circle
                    cx={x}
                    cy={y}
                    r={isHover ? "5.5" : "4.5"}
                    fill={dotFill}
                    stroke="var(--coral)"
                    strokeWidth="2.2"
                  />
                </>
              )}
              {isMiddle ? (
                <text
                  x={tx}
                  y={ty}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize="12.5"
                  fill="var(--ink-2)"
                >
                  <tspan fontWeight={isHover ? 600 : 500}>{dimension.label}</tspan>
                  <tspan
                    dx="5"
                    fontWeight={600}
                    fill={scoreColor}
                    fontFamily="Inter, system-ui, sans-serif"
                  >
                    {scoreText}
                  </tspan>
                </text>
              ) : (
                <text
                  x={tx}
                  y={ty - 7}
                  textAnchor={anchor}
                  dominantBaseline="central"
                  fontSize="12.5"
                  fill="var(--ink-2)"
                >
                  <tspan x={tx} fontWeight={isHover ? 600 : 500}>
                    {dimension.label}
                  </tspan>
                  <tspan
                    x={tx}
                    dy="16"
                    fontSize="12"
                    fontWeight={600}
                    fill={scoreColor}
                    fontFamily="Inter, system-ui, sans-serif"
                  >
                    {scoreText}
                  </tspan>
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {hasBaseline && (
        <div className="mt-1 flex items-center justify-center gap-4 text-[11.5px] text-ink-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 rounded-full bg-coral-500 inline-block" />
            {currentLabel}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t-2 border-dashed border-sky-500 inline-block" />
            {baselineLabel}
          </span>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Multi-Session Score Trend Chart (Warm Coach C/D)                    */
/* ------------------------------------------------------------------ */
export type TrendPoint = {
  id?: string;
  label: string;
  score: number;
  subtitle?: string;
};

export function TrendChart({
  points,
  max,
  min,
  height = 216,
  emptyText = "完成首场面试或练习后，这里会绘制你的综合分成长趋势。",
  onSelect,
  className,
}: {
  points: TrendPoint[];
  max?: number;
  min?: number;
  height?: number;
  emptyText?: string;
  onSelect?: (point: TrendPoint, index: number) => void;
  className?: string;
}) {
  const id = useId().replace(/:/g, "");
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const isRubricScale = useMemo(() => {
    if (max != null) return max <= 5;
    return points.length > 0 && points.every((p) => p.score <= 4.5);
  }, [points, max]);

  const bounds = useMemo(() => {
    if (!points.length) return { lo: 0, hi: 100, ticks: [25, 50, 75, 100] };
    if (isRubricScale) {
      const hi = max ?? 4;
      const lo = min ?? 0;
      return { lo, hi, ticks: [1, 2, 3, 4].filter((t) => t >= lo && t <= hi) };
    }
    const rawMin = Math.min(...points.map((p) => p.score));
    const rawMax = Math.max(...points.map((p) => p.score));
    const lo = min ?? Math.max(0, Math.floor((rawMin - 8) / 10) * 10);
    const hi = max ?? Math.min(100, Math.max(lo + 30, Math.ceil((rawMax + 6) / 10) * 10));
    const step = Math.max(10, Math.round((hi - lo) / 3 / 5) * 5);
    const ticks: number[] = [];
    for (let v = lo; v <= hi; v += step) ticks.push(v);
    if (ticks[ticks.length - 1] !== hi) ticks.push(hi);
    return { lo, hi, ticks: ticks.slice(0, 5) };
  }, [points, isRubricScale, max, min]);

  if (!points.length) {
    return (
      <div
        className={clsx(
          "flex flex-col items-center justify-center text-center rounded-2xl border border-dashed border-line bg-cream/60 px-6 py-8",
          className,
        )}
        style={{ minHeight: height }}
      >
        <svg viewBox="0 0 120 72" className="w-24 h-14" aria-hidden="true">
          <path
            d="M12 54 C 34 50, 46 34, 66 36 C 84 38, 94 20, 108 16"
            fill="none"
            stroke="var(--line-strong)"
            strokeWidth="2.5"
            strokeDasharray="4 4"
            strokeLinecap="round"
          />
          <circle cx="108" cy="16" r="5" fill="var(--coral)" opacity="0.85" />
          <circle cx="66" cy="36" r="4" fill="var(--mint)" opacity="0.7" />
        </svg>
        <p className="mt-2 text-[13px] text-ink-3 max-w-[30ch] leading-relaxed">{emptyText}</p>
      </div>
    );
  }

  const W = 560;
  const H = height;
  const pad = { l: 34, r: 24, t: 30, b: 30 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;

  const xAt = (i: number) =>
    points.length === 1 ? pad.l + plotW / 2 : pad.l + (i * plotW) / (points.length - 1);
  const yAt = (score: number) => {
    const clamped = Math.max(bounds.lo, Math.min(bounds.hi, score));
    const span = Math.max(bounds.hi - bounds.lo, 1);
    return pad.t + ((bounds.hi - clamped) / span) * plotH;
  };

  const coords: [number, number][] = points.map((p, i) => [xAt(i), yAt(p.score)]);
  const fp = (pt: [number, number]) => `${pt[0].toFixed(1)},${pt[1].toFixed(1)}`;

  let linePath = "";
  let areaPath = "";
  if (coords.length >= 2) {
    linePath = `M${fp(coords[0])}`;
    for (let i = 0; i < coords.length - 1; i++) {
      const p0 = coords[i - 1] || coords[i];
      const p1 = coords[i];
      const p2 = coords[i + 1];
      const p3 = coords[i + 2] || p2;
      const c1: [number, number] = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2: [number, number] = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      linePath += ` C${fp(c1)} ${fp(c2)} ${fp(p2)}`;
    }
    areaPath = `${linePath} L${coords[coords.length - 1][0].toFixed(1)},${H - pad.b} L${coords[0][0].toFixed(1)},${H - pad.b} Z`;
  }

  const formatVal = (v: number) =>
    isRubricScale ? (Number.isInteger(v) ? `${v}` : v.toFixed(1)) : `${Math.round(v)}`;

  const badgeIdx = activeIdx ?? points.length - 1;
  const badgePt = coords[badgeIdx];
  const badgeItem = points[badgeIdx];
  const delta =
    badgeIdx > 0 ? Number((badgeItem.score - points[badgeIdx - 1].score).toFixed(1)) : null;

  return (
    <div
      className={clsx("os-trend", className)}
      onMouseLeave={() => setActiveIdx(null)}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full block overflow-visible"
        style={{ height }}
        role="img"
        aria-label={`近 ${points.length} 场综合分趋势：${points.map((p) => `${p.label} ${formatVal(p.score)}分`).join("、")}`}
        onMouseMove={(event) => {
          if (points.length < 2) {
            setActiveIdx(0);
            return;
          }
          const rect = event.currentTarget.getBoundingClientRect();
          const relX = ((event.clientX - rect.left) / Math.max(rect.width, 1)) * W;
          const rawIdx = Math.round(((relX - pad.l) / plotW) * (points.length - 1));
          setActiveIdx(Math.max(0, Math.min(points.length - 1, rawIdx)));
        }}
      >
        <defs>
          <linearGradient id={`trend-area-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--coral)" stopOpacity="0.24" />
            <stop offset="100%" stopColor="var(--coral)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`trend-line-${id}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#FFB596" />
            <stop offset="100%" stopColor="var(--coral)" />
          </linearGradient>
        </defs>

        {bounds.ticks.map((tick, idx) => {
          const y = yAt(tick);
          return (
            <g key={tick}>
              <line
                x1={pad.l}
                x2={W - pad.r}
                y1={y}
                y2={y}
                stroke="var(--line)"
                strokeDasharray={idx === 0 ? undefined : "3 4"}
              />
              <text
                x={pad.l - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="var(--ink-3)"
                fontFamily="Inter, system-ui, sans-serif"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {points.length === 1 && (
          <line
            x1={pad.l}
            x2={W - pad.r}
            y1={coords[0][1]}
            y2={coords[0][1]}
            stroke="var(--coral)"
            strokeOpacity="0.35"
            strokeDasharray="4 4"
          />
        )}

        {areaPath && <path d={areaPath} fill={`url(#trend-area-${id})`} />}

        {activeIdx != null && (
          <line
            x1={coords[activeIdx][0]}
            x2={coords[activeIdx][0]}
            y1={pad.t}
            y2={H - pad.b}
            stroke="var(--coral)"
            strokeOpacity="0.35"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
        )}

        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke={`url(#trend-line-${id})`}
            strokeWidth="3"
            strokeLinecap="round"
          />
        )}

        {points.map((p, idx) => {
          const [cxPt, cyPt] = coords[idx];
          const isLast = idx === points.length - 1;
          const isFocused = idx === badgeIdx;
          return (
            <g
              key={p.id ?? `${p.label}-${idx}`}
              onClick={() => onSelect?.(p, idx)}
              style={{ cursor: onSelect ? "pointer" : "default" }}
            >
              <text
                x={cxPt}
                y={H - 8}
                textAnchor="middle"
                fontSize="11"
                fill={isFocused ? "var(--ink)" : "var(--ink-3)"}
                fontWeight={isFocused ? 600 : 400}
                fontFamily="Inter, system-ui, sans-serif"
              >
                {p.label}
              </text>
              {(isLast || isFocused) && (
                <circle cx={cxPt} cy={cyPt} r="11" fill="var(--coral)" opacity="0.16" />
              )}
              <circle
                cx={cxPt}
                cy={cyPt}
                r={isFocused ? 6 : isLast ? 5.2 : 4}
                fill={isFocused || isLast ? "var(--coral)" : "var(--surface)"}
                stroke="var(--coral)"
                strokeWidth="2.2"
              />
            </g>
          );
        })}

        {badgePt && (
          <g
            transform={`translate(${Math.min(Math.max(badgePt[0] - 20, pad.l), W - pad.r - 40).toFixed(1)},${Math.max(4, badgePt[1] - 32).toFixed(1)})`}
          >
            <rect width="40" height="22" rx="11" fill="var(--ink)" />
            <text
              x="20"
              y="15"
              textAnchor="middle"
              fontSize="12"
              fontWeight="600"
              fill="var(--bg)"
              fontFamily="Inter, system-ui, sans-serif"
            >
              {formatVal(badgeItem.score)}
            </text>
          </g>
        )}
      </svg>

      {activeIdx != null && (
        <div
          className="os-chart-tip absolute top-1 right-1 flex items-center gap-2"
          aria-live="polite"
        >
          <span className="opacity-75">
            {badgeItem.label}
            {badgeItem.subtitle ? ` · ${badgeItem.subtitle}` : ""}
          </span>
          <strong className="num">{formatVal(badgeItem.score)} 分</strong>
          {delta != null && delta !== 0 && (
            <span
              className="num font-semibold"
              style={{ color: delta > 0 ? "var(--mint)" : "var(--coral)" }}
            >
              {delta > 0 ? `+${delta}` : `${delta}`}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
