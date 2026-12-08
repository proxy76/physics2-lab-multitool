// Purpose-built SVG plot (decision D3): error bars, fit lines, highlighted outliers, a residual panel,
// and report-ready export (same renderer, print palette, fixed size).
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { Plot as PlotData } from "../lib/engineTypes";

export interface Palette {
  bg: string;
  grid: string;
  gridMajor: string;
  axis: string;
  text: string;
  muted: string;
  fit: string;
  bad: string;
  series: string[];
  font: string;
}

const SCREEN: Palette = {
  bg: "transparent",
  grid: "var(--grid-minor)",
  gridMajor: "var(--grid-major)",
  axis: "var(--muted)",
  text: "var(--text)",
  muted: "var(--muted)",
  fit: "var(--fit)",
  bad: "var(--bad)",
  series: ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)"],
  font: "var(--font-ui)",
};

export const PRINT: Palette = {
  bg: "#ffffff",
  grid: "#f3d9c4",
  gridMajor: "#e2a77a",
  axis: "#222222",
  text: "#111111",
  muted: "#444444",
  fit: "#111111",
  bad: "#c0261c",
  series: ["#b4530f", "#0a6f82", "#5b3fb8", "#1d7a36"],
  font: "Helvetica, Arial, sans-serif",
};

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
const sup = (n: number) => String(n).split("").map((c) => SUP[c] ?? c).join("");

export function niceTicks(lo: number, hi: number, n = 5): number[] {
  if (!(hi > lo)) {
    const d = Math.abs(lo) || 1;
    lo -= d * 0.1;
    hi += d * 0.1;
  }
  const raw = (hi - lo) / n;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => (hi - lo) / s <= n + 1) ?? 10 * mag;
  const start = Math.ceil(lo / step - 1e-9) * step;
  const out: number[] = [];
  for (let v = start; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}

function exponentOf(ticks: number[]): number {
  const m = Math.max(...ticks.map((t) => Math.abs(t)));
  if (!m) return 0;
  const k = Math.floor(Math.log10(m));
  return k >= 4 || k <= -3 ? k : 0;
}

function fmtTick(v: number, k: number, step: number): string {
  const s = v / Math.pow(10, k);
  const d = Math.max(0, -Math.floor(Math.log10(step / Math.pow(10, k)) + 1e-9));
  return s.toFixed(Math.min(d, 6)).replace("-", "−");
}

interface Range {
  lo: number;
  hi: number;
}

function range(vals: number[], zero?: boolean): Range {
  const f = vals.filter((v) => Number.isFinite(v));
  let lo = Math.min(...f);
  let hi = Math.max(...f);
  if (zero) {
    lo = Math.min(lo, 0);
    hi = Math.max(hi, 0);
  }
  if (!f.length) return { lo: 0, hi: 1 };
  const pad = (hi - lo) * 0.06 || Math.abs(hi) * 0.1 || 1;
  return { lo: zero && lo === 0 ? 0 : lo - pad, hi: zero && hi === 0 ? 0 : hi + pad };
}

function axisLabel(a: { label: string; unit: string }, k: number) {
  const unit = a.unit ? (k ? `10${sup(k)} ${a.unit}` : a.unit) : k ? `×10${sup(k)}` : "";
  return unit ? `${a.label} (${unit})` : a.label;
}

interface Layout {
  mainH: number; resH: number; H: number; m: { l: number; r: number; t: number; b: number }; pw: number; ph: number;
  xr: Range; yr: Range; xt: number[]; yt: number[]; kx: number; ky: number; stepx: number; stepy: number;
  X: (v: number) => number; Y: (v: number) => number;
}

export function layout(plot: PlotData, width: number, residuals: boolean): Layout {
  const mainH = Math.round(Math.max(220, Math.min(420, width * 0.62)));
  const resH = residuals && plot.residuals ? 92 : 0;
  const m = { l: 62, r: 14, t: 14, b: 46 };
  const H = mainH + (resH ? resH + 30 : 0);
  const pw = width - m.l - m.r;
  const ph = mainH - m.t - m.b;

  const xs: number[] = [];
  const ys: number[] = [];
  plot.series.forEach((s) => {
    s.x.forEach((x, i) => {
      xs.push(x);
      const e = s.yerr?.[i] ?? 0;
      ys.push(s.y[i] - e, s.y[i] + e);
    });
  });
  const xr = range(xs, plot.xZero);
  const yr = range(ys, plot.yZero);
  const xt = niceTicks(xr.lo, xr.hi, Math.max(3, Math.round(pw / 80)));
  const yt = niceTicks(yr.lo, yr.hi, Math.max(3, Math.round(ph / 55)));
  return {
    mainH, resH, H, m, pw, ph, xr, yr, xt, yt, kx: exponentOf(xt), ky: exponentOf(yt),
    stepx: xt.length > 1 ? xt[1] - xt[0] : 1, stepy: yt.length > 1 ? yt[1] - yt[0] : 1,
    X: (v) => m.l + ((v - xr.lo) / (xr.hi - xr.lo)) * pw,
    Y: (v) => m.t + ph - ((v - yr.lo) / (yr.hi - yr.lo)) * ph,
  };
}

const lineColor = (s: PlotData["series"][number], P: Palette) => (s.name.includes("drawn") ? P.series[2] : s.dash ? P.muted : P.fit);

/** Colour of every "points" series, in the order the plot paints them (excluded points are muted). */
function pointColors(plot: PlotData, P: Palette): (string | null)[] {
  let n = 0;
  return plot.series.map((s) => (s.kind !== "points" ? null : s.name === "excluded" ? P.muted : P.series[n++ % P.series.length]));
}

/** y of a polyline at x (linear between its vertices, so exact for a straight fit line), or null outside it. */
export function lineYAt(s: { x: number[]; y: number[] }, x: number): number | null {
  for (let i = 0; i + 1 < s.x.length; i++) {
    const [x0, x1, y0, y1] = [s.x[i], s.x[i + 1], s.y[i], s.y[i + 1]];
    if ((x - x0) * (x - x1) <= 0) return x1 === x0 ? y0 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return s.x.length === 1 && s.x[0] === x ? s.y[0] : null;
}

/** Up to 6 significant digits, scientific (×10ⁿ) for very large or small values, typographic minus. */
export function fmtNum(v: number): string {
  if (!Number.isFinite(v)) return "—";
  if (v === 0) return "0";
  const a = Math.abs(v);
  let out: string;
  if (a >= 1e-3 && a < 1e6) out = String(Number(v.toPrecision(6)));
  else {
    const k = Math.floor(Math.log10(a));
    let man = Number((v / Math.pow(10, k)).toPrecision(6));
    let kk = k;
    if (Math.abs(man) >= 10) { man /= 10; kk += 1; }
    out = `${man}×10${sup(kk)}`;
  }
  return out.replace("-", "−");
}

export type Hover =
  | { kind: "point"; sx: number; sy: number; name: string; x: number; y: number; color: string }
  | { kind: "line"; sx: number; x: number; rows: { name: string; y: number; sy: number; color: string }[] };

const HIT = 18; // px: a data point within this distance of the pointer wins over the lines

/** What the pointer at (px, py) in SVG coordinates reads off the plot: the nearest data point, else every line at that x. */
export function hoverAt(plot: PlotData, L: Layout, px: number, py: number, P: Palette = SCREEN): Hover | null {
  const { m, pw, ph, X, Y } = L;
  if (px < m.l || px > m.l + pw || py < m.t || py > m.t + ph) return null;
  const colors = pointColors(plot, P);
  type PointHover = Extract<Hover, { kind: "point" }>;
  let best: PointHover | null = null;
  let bestD = Infinity;
  let nearestX: PointHover | null = null;
  let nearestDX = Infinity;
  for (const [si, s] of plot.series.entries()) {
    if (s.kind !== "points" && s.kind !== "marker") continue;
    for (const [i, x] of s.x.entries()) {
      const sx = X(x);
      const sy = Y(s.y[i]);
      const h: PointHover = { kind: "point", sx, sy, name: s.labels?.[i] ?? s.label ?? s.name, x, y: s.y[i], color: colors[si] ?? P.series[0] };
      const d = Math.hypot(sx - px, sy - py);
      if (d < bestD) { bestD = d; best = h; }
      if (Math.abs(sx - px) < nearestDX) { nearestDX = Math.abs(sx - px); nearestX = h; }
    }
  }
  if (best && bestD <= HIT) return best;
  const x = L.xr.lo + ((px - m.l) / pw) * (L.xr.hi - L.xr.lo);
  const rows = plot.series.flatMap((s) => {
    if (s.kind !== "line") return [];
    const y = lineYAt(s, x);
    return y == null ? [] : [{ name: s.name, y, sy: Y(y), color: lineColor(s, P) }];
  });
  if (rows.length) return { kind: "line", sx: px, x, rows };
  return nearestX; // a points-only plot: snap to the nearest x
}

export function PlotSvg({ plot, width, palette = SCREEN, selected, onSelect, residuals = true, hover, onHover }: {
  plot: PlotData;
  width: number;
  palette?: Palette;
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  residuals?: boolean;
  hover?: Hover | null;
  onHover?: (h: Hover | null, L: Layout) => void;
}) {
  const P = palette;
  const L = layout(plot, width, residuals);
  const { mainH, resH, H, m, pw, ph, xt, yt, X, Y, kx, ky, stepx, stepy } = L;
  const colors = pointColors(plot, P);

  const resid = plot.residuals;
  const rz = resid ? resid.y : [];
  const rr = resid ? Math.max(...rz.map(Math.abs), 1e-300) * 1.25 : 1;
  const R0 = mainH + 22;
  const RY = (v: number) => R0 + resH / 2 - (v / rr) * (resH / 2 - 6);
  const track = (ev: PointerEvent<SVGSVGElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    const k = width / (r.width || width);
    onHover?.(hoverAt(plot, L, (ev.clientX - r.left) * k, (ev.clientY - r.top) * k, P), L);
  };

  return (
    <svg viewBox={`0 0 ${width} ${H}`} width={width} height={H} role="img" aria-label={plot.title} style={{ fontFamily: P.font, display: "block" }}
      xmlns="http://www.w3.org/2000/svg" onClick={() => onSelect?.(null)}
      onPointerMove={onHover ? track : undefined} onPointerDown={onHover ? track : undefined}
      onPointerLeave={onHover ? (ev) => ev.pointerType === "mouse" && onHover(null, L) : undefined}>
      {P.bg !== "transparent" && <rect x={0} y={0} width={width} height={H} fill={P.bg} />}
      {/* millimetre grid inside the plot area */}
      <g>
        {xt.map((t) => <line key={"gx" + t} x1={X(t)} x2={X(t)} y1={m.t} y2={m.t + ph} stroke={P.gridMajor} strokeWidth={1} />)}
        {yt.map((t) => <line key={"gy" + t} y1={Y(t)} y2={Y(t)} x1={m.l} x2={m.l + pw} stroke={P.gridMajor} strokeWidth={1} />)}
        {xt.slice(0, -1).flatMap((t) => [1, 2, 3, 4].map((j) => t + (stepx * j) / 5)).map((t, i) => (
          <line key={"mx" + i} x1={X(t)} x2={X(t)} y1={m.t} y2={m.t + ph} stroke={P.grid} strokeWidth={1} />
        ))}
        {yt.slice(0, -1).flatMap((t) => [1, 2, 3, 4].map((j) => t + (stepy * j) / 5)).map((t, i) => (
          <line key={"my" + i} y1={Y(t)} y2={Y(t)} x1={m.l} x2={m.l + pw} stroke={P.grid} strokeWidth={1} />
        ))}
      </g>
      <rect x={m.l} y={m.t} width={pw} height={ph} fill="none" stroke={P.axis} strokeWidth={1} />
      {xt.map((t) => (
        <text key={"tx" + t} x={X(t)} y={m.t + ph + 16} fontSize={11} fill={P.muted} textAnchor="middle">{fmtTick(t, kx, stepx)}</text>
      ))}
      {yt.map((t) => (
        <text key={"ty" + t} x={m.l - 6} y={Y(t) + 4} fontSize={11} fill={P.muted} textAnchor="end">{fmtTick(t, ky, stepy)}</text>
      ))}
      <text x={m.l + pw / 2} y={m.t + ph + 36} fontSize={12} fill={P.text} textAnchor="middle">{axisLabel(plot.x, kx)}</text>
      <text x={14} y={m.t + ph / 2} fontSize={12} fill={P.text} textAnchor="middle" transform={`rotate(-90 14 ${m.t + ph / 2})`}>{axisLabel(plot.y, ky)}</text>
      <clipPath id={`clip-${plot.id}`}>
        <rect x={m.l} y={m.t} width={pw} height={ph} />
      </clipPath>
      <g clipPath={`url(#clip-${plot.id})`}>
        {plot.series.map((s, si) =>
          s.kind === "line" ? (
            <polyline key={si} fill="none" stroke={lineColor(s, P)} strokeWidth={s.dash ? 1.4 : 1.8}
              strokeDasharray={s.dash ? "6 5" : undefined} points={s.x.map((x, i) => `${X(x)},${Y(s.y[i])}`).join(" ")} />
          ) : null,
        )}
      </g>
      {plot.series.map((s, si) => {
        if (s.kind === "marker")
          return (
            <g key={si}>
              <path d={`M${X(s.x[0])},${Y(s.y[0]) - 7} l7,7 l-7,7 l-7,-7z`} fill={P.series[0]} stroke={P.text} strokeWidth={1} />
              {s.label && (
                // below-right of the marker when it sits near the top edge, so the frame never crosses it
                <text x={X(s.x[0]) + 12} y={Y(s.y[0]) - 8 < m.t + 14 ? Y(s.y[0]) + 20 : Y(s.y[0]) - 8} fontSize={11} fill={P.text}
                  stroke={P.bg === "transparent" ? "var(--bg)" : P.bg} strokeWidth={3} paintOrder="stroke" strokeLinejoin="round">{s.label}</text>
              )}
            </g>
          );
        if (s.kind !== "points") return null;
        const color = colors[si]!;
        return (
          <g key={si}>
            {s.x.map((x, i) => {
              const id = s.ids?.[i];
              const hi = s.highlight?.[i];
              const e = s.yerr?.[i];
              const sel = id != null && id === selected;
              return (
                <g key={i} onClick={(ev) => { ev.stopPropagation(); onSelect?.(id ?? null); }} style={{ cursor: onSelect ? "pointer" : undefined }}>
                  {e ? <line x1={X(x)} x2={X(x)} y1={Y(s.y[i] - e)} y2={Y(s.y[i] + e)} stroke={color} strokeWidth={1.4} /> : null}
                  {e ? <line x1={X(x) - 4} x2={X(x) + 4} y1={Y(s.y[i] - e)} y2={Y(s.y[i] - e)} stroke={color} strokeWidth={1.4} /> : null}
                  {e ? <line x1={X(x) - 4} x2={X(x) + 4} y1={Y(s.y[i] + e)} y2={Y(s.y[i] + e)} stroke={color} strokeWidth={1.4} /> : null}
                  <circle cx={X(x)} cy={Y(s.y[i])} r={sel ? 6.5 : 4.5} fill={s.name === "excluded" ? "none" : color} stroke={s.name === "excluded" ? color : P.bg === "transparent" ? "var(--bg)" : P.bg} strokeWidth={1.5} />
                  {hi && <circle cx={X(x)} cy={Y(s.y[i])} r={10} fill="none" stroke={P.bad} strokeWidth={2} />}
                  <circle cx={X(x)} cy={Y(s.y[i])} r={16} fill="transparent" />
                </g>
              );
            })}
          </g>
        );
      })}
      {hover && (
        <g pointerEvents="none">
          {hover.kind === "line" ? (
            <>
              <line x1={hover.sx} x2={hover.sx} y1={m.t} y2={m.t + ph} stroke={P.muted} strokeWidth={1} strokeDasharray="3 3" />
              {hover.rows.filter((r) => r.sy >= m.t && r.sy <= m.t + ph).map((r, i) => (
                <circle key={i} cx={hover.sx} cy={r.sy} r={4} fill={r.color} stroke="var(--bg)" strokeWidth={2} />
              ))}
            </>
          ) : (
            <circle cx={hover.sx} cy={hover.sy} r={8} fill="none" stroke={P.text} strokeWidth={1.5} />
          )}
        </g>
      )}
      {resid && resH > 0 && (
        <g>
          <rect x={m.l} y={R0} width={pw} height={resH} fill="none" stroke={P.axis} strokeWidth={1} />
          <line x1={m.l} x2={m.l + pw} y1={RY(0)} y2={RY(0)} stroke={P.muted} strokeDasharray="4 4" />
          <text x={m.l - 6} y={R0 + 12} fontSize={10} fill={P.muted} textAnchor="end">resid.</text>
          {resid.x.map((x, i) => {
            const bad = resid.bad ? resid.bad[i] : Math.abs(resid.z[i]) > 2.5;
            return (
              <g key={i}>
                <line x1={X(x)} x2={X(x)} y1={RY(0)} y2={RY(resid.y[i])} stroke={bad ? P.bad : P.series[0]} strokeWidth={2} />
                <circle cx={X(x)} cy={RY(resid.y[i])} r={3} fill={bad ? P.bad : P.series[0]} />
              </g>
            );
          })}
        </g>
      )}
    </svg>
  );
}

export function Plot({ plot, selected, onSelect }: { plot: PlotData; selected?: string | null; onSelect?: (id: string | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(360);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // each points series in its own colour, as drawn (D₁ and D₂ on one plot)
  const legend = useMemo(() => {
    const colors = pointColors(plot, SCREEN);
    return plot.series.map((s, i) => ({ s, dot: colors[i] })).filter(({ s }) => s.kind !== "marker");
  }, [plot]);
  const sel = selected ? findPoint(plot, selected) : null;
  const [hov, setHov] = useState<{ h: Hover; L: Layout } | null>(null);
  useEffect(() => setHov(null), [plot, w]);
  return (
    <figure className="plot">
      <figcaption className="plot-title">{plot.title}</figcaption>
      <div ref={ref} className="plot-surface">
        <PlotSvg plot={plot} width={w} selected={selected} onSelect={onSelect} hover={hov?.h}
          onHover={(h, L) => setHov(h ? { h, L } : null)} />
        {hov && <PlotTip h={hov.h} L={hov.L} width={w} plot={plot} />}
      </div>
      {sel && (
        <p className="plot-readout num">
          {sel.label ?? sel.id}: x = {sel.x.toPrecision(5)}, y = {sel.y.toPrecision(5)}
          {sel.z != null ? `, residual ${sel.z.toFixed(2)} σ` : ""}
        </p>
      )}
      <div className="plot-foot">
        <ul className="legend">
          {legend.map(({ s, dot }, i) => (
            <li key={i} data-kind={s.kind} data-dash={s.dash ? "1" : undefined} style={dot ? ({ "--dot": dot } as CSSProperties) : undefined}>{s.name}</li>
          ))}
        </ul>
        <div className="plot-export">
          <button type="button" className="btn small ghost" onClick={() => exportPlot(plot, "svg")}>SVG</button>
          <button type="button" className="btn small ghost" onClick={() => exportPlot(plot, "png")}>PNG</button>
        </div>
      </div>
    </figure>
  );
}

const withUnit = (v: number, unit: string) => (unit ? `${fmtNum(v)} ${unit}` : fmtNum(v));

function TipRow({ color, lines, name }: { color: string; lines: string[]; name: string }) {
  return (
    <div className="plot-tip-row">
      <i style={{ borderColor: color }} />
      <div>{lines.map((l) => <p key={l}><b>{l}</b></p>)}<p className="plot-tip-name">{name}</p></div>
    </div>
  );
}

/** The hover readout: exact coordinates, values first, the series name after (a short stroke keys its colour). */
function PlotTip({ h, L, width, plot }: { h: Hover; L: Layout; width: number; plot: PlotData }) {
  const right = h.sx > width / 2;
  const top = h.kind === "point" ? Math.min(Math.max(h.sy - 12, L.m.t), L.m.t + L.ph * 0.6) : L.m.t + 4;
  const style = { top, ...(right ? { right: width - h.sx + 12 } : { left: h.sx + 12 }) };
  const { x: ax, y: ay } = plot;
  return (
    <div className="plot-tip num" style={style} role="status">
      {h.kind === "point" ? (
        <TipRow color={h.color} lines={[`${ax.label} = ${withUnit(h.x, ax.unit)}`, `${ay.label} = ${withUnit(h.y, ay.unit)}`]} name={h.name} />
      ) : (
        <>
          <p className="plot-tip-head">{ax.label} = <b>{withUnit(h.x, ax.unit)}</b></p>
          {h.rows.map((r, i) => <TipRow key={i} color={r.color} lines={[`${ay.label} = ${withUnit(r.y, ay.unit)}`]} name={r.name} />)}
        </>
      )}
    </div>
  );
}

function findPoint(plot: PlotData, id: string) {
  for (const s of plot.series) {
    const i = s.ids?.indexOf(id) ?? -1;
    if (i >= 0) {
      const ri = plot.residuals?.ids?.indexOf(id) ?? -1;
      return { id, x: s.x[i], y: s.y[i], label: s.labels?.[i], z: ri >= 0 ? plot.residuals!.z[ri] : null };
    }
  }
  return null;
}

// Rendered into a detached node with the client renderer we already ship (react-dom/server
// would add ~200 kB to the bundle for this one button).
export function plotSvgString(plot: PlotData, width = 900): string {
  const host = document.createElement("div");
  const root = createRoot(host);
  flushSync(() => root.render(<PlotSvg plot={plot} width={width} palette={PRINT} />));
  const body = host.innerHTML;
  root.unmount();
  return `<?xml version="1.0" encoding="UTF-8"?>\n${body.replace("<svg", `<svg data-title="${plot.title.replace(/"/g, "'")}"`)}`;
}

export function download(name: string, data: Blob | string, type = "text/plain") {
  const blob = typeof data === "string" ? new Blob([data], { type }) : data;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 500);
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export async function exportPlot(plot: PlotData, kind: "svg" | "png") {
  const svg = plotSvgString(plot);
  if (kind === "svg") return download(`${slug(plot.title)}.svg`, svg, "image/svg+xml");
  const img = new Image();
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  await new Promise<void>((res, rej) => {
    img.onload = () => res();
    img.onerror = () => rej(new Error("render failed"));
    img.src = url;
  });
  const scale = 2;
  const c = document.createElement("canvas");
  c.width = img.width * scale;
  c.height = img.height * scale;
  const ctx = c.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.drawImage(img, 0, 0);
  URL.revokeObjectURL(url);
  c.toBlob((b) => b && download(`${slug(plot.title)}.png`, b), "image/png");
}
