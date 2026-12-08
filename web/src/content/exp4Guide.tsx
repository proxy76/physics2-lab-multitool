// Exp 4 helpers: the live "the app calculated" panel of the Run step and the guided analysis
// (§4.5–4.7) laid out like the final sheet: table → U^(−1/2), D = (inner + outer)/2 → one graph with
// both rings → LSM of D = m·U^(−1/2) per ring (sums, m, S_yy, s_ε², s_m) → d = C/m, σ_d → conclusions.
// Every number comes from the engine (extra.guide): each written value is the rounded result of its
// formula applied to the values written before it, so every line can be redone on a calculator.
import type { ReactNode } from "react";
import { Field } from "../components/Field";
import { Plot } from "../components/Plot";
import { Tex } from "../components/Tex";
import type { EngineResult, Plot as PlotT } from "../lib/engineTypes";
import { go } from "../lib/router";
import { getPath, setPath } from "../lib/store";
import type { AnalysisProps } from "./types";

interface Row {
  id: string; U: string; x: string; x_tex: string; D_tex: string; excluded: boolean; ratio?: string;
  d1_in: string; d1_out: string; D1: string; d2_in: string; d2_out: string; D2: string;
}
interface Axis { from: string; to: string; per_cm: string; per_mm: string }
interface Graph { paper: string; x: Axis; y: Axis; points: { x: string; D1: string; D2: string }[] }
interface Ring {
  n: number; Sx: string; Sxx: string; Sy: string; Sxy: string; Syy: string; num: string; den: string; q: string; m: string; m4: string; b: string;
  negative: boolean; se2?: string; sm?: string; d?: string; sd?: string; d_r?: string | null; sd_r?: string | null; report?: string;
  ref?: string; dev_pct?: string; z?: string | null;
  check: { x1: string; y1: string; x2: string; y2: string };
  tex: { Sx: string; Sxx: string; Sy: string; Sxy: string; Syy: string; num: string; den: string; m: string; t12: string; t3: string; se2?: string; sm?: string; d?: string; sd?: string; result?: string };
  graphical?: { bad?: boolean; m?: string; d?: string; tex?: string; d_tex?: string; diff_pct?: string };
}
interface Guide {
  rows: Row[]; stage: number; C: string; C_scaled: boolean; rings: Partial<Record<"1" | "2", Ring>>;
  graph?: Graph | null; plot?: PlotT; shared?: boolean; d_ratio?: string;
}

const guideOf = (r: EngineResult | null): Guide | undefined => r?.extra?.guide;

function GStep({ n, title, guide, children }: { n: string; title: string; guide?: string; children: ReactNode }) {
  return (
    <section className="ga-step">
      <h3><span className="ga-num">{n}</span>{title}{guide && <span className="ga-ref"> {guide}</span>}</h3>
      {children}
    </section>
  );
}

const T = ({ t }: { t: string }) => <Tex tex={t} display />;
const F = ({ t, excluded }: { t: string; excluded?: boolean }) => <div className={`ga-formula${excluded ? " excluded" : ""}`}><T t={t} /></div>;

/** The data table as on the sheet: U | U^(−1/2) | D₁ inner, outer, mean | D₂ inner, outer, mean. */
export function SheetTable({ g }: { g: Guide }) {
  return (
    <div className="table-scroll">
      <table className="rich-table num">
        <thead>
          <tr><th rowSpan={2}>U (kV)</th><th rowSpan={2}>U<sup>−1/2</sup> (kV<sup>−1/2</sup>)</th><th colSpan={3}>D<sub>1</sub> (cm)</th><th colSpan={3}>D<sub>2</sub> (cm)</th></tr>
          <tr><th>Inner</th><th>Outer</th><th>D<sub>1</sub></th><th>Inner</th><th>Outer</th><th>D<sub>2</sub></th></tr>
        </thead>
        <tbody>
          {g.rows.map((r) => (
            <tr key={r.id} className={r.excluded ? "excluded" : undefined}>
              <td>{r.U}</td><td>{r.x}</td><td>{r.d1_in}</td><td>{r.d1_out}</td><td><b>{r.D1}</b></td><td>{r.d2_in}</td><td>{r.d2_out}</td><td><b>{r.D2}</b></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Scales({ graph }: { graph: Graph }) {
  return (
    <>
      <p>Suggested scales for {graph.paper} (27 cm wide, 18 cm tall). The axes do not have to start at 0. If you do start at 0, draw a break (≈) on the axis, as the previous team did:</p>
      <div className="table-scroll">
        <table className="rich-table">
          <thead><tr><th>Axis</th><th>Start at</th><th>1 cm of paper</th><th>1 mm of paper</th><th>Ends at</th></tr></thead>
          <tbody>
            <tr><td>Horizontal: U<sup>−1/2</sup> (kV<sup>−1/2</sup>)</td><td className="num">{graph.x.from}</td><td className="num">{graph.x.per_cm}</td><td className="num">{graph.x.per_mm}</td><td className="num">{graph.x.to}</td></tr>
            <tr><td>Vertical: D (cm)</td><td className="num">{graph.y.from}</td><td className="num">{graph.y.per_cm}</td><td className="num">{graph.y.per_mm}</td><td className="num">{graph.y.to}</td></tr>
          </tbody>
        </table>
      </div>
      <p>Mark one small cross for each point, D<sub>1</sub> in one colour and D<sub>2</sub> in another (the sheet uses green and red):</p>
      <div className="table-scroll">
        <table className="rich-table num">
          <tbody>
            <tr><th>U<sup>−1/2</sup></th>{graph.points.map((p, i) => <td key={i}>{p.x}</td>)}</tr>
            <tr><th>D<sub>1</sub> (cm)</th>{graph.points.map((p, i) => <td key={i}>{p.D1 || "—"}</td>)}</tr>
            <tr><th>D<sub>2</sub> (cm)</th>{graph.points.map((p, i) => <td key={i}>{p.D2 || "—"}</td>)}</tr>
          </tbody>
        </table>
      </div>
    </>
  );
}

// --------------------------------------------------------------------------------- Run step panels

/** Under the measuring step: U^(−1/2) and D₁, D₂ of the newest voltage, then d₁, d₂ once there are 3. */
export function measurePanel(r: EngineResult | null): ReactNode {
  const g = guideOf(r);
  const last = g?.rows.filter((x) => !x.excluded && (x.D1 || x.D2)).pop();
  if (!g || !last) return <p className="calc-wait">Type the inner and outer diameters for a voltage: the app computes U<sup>−1/2</sup> and the mean diameters here.</p>;
  const r1 = g.rings["1"], r2 = g.rings["2"];
  return (
    <section className="calc-panel" aria-live="polite">
      <p className="calc-title">The app calculated (U = {last.U} kV)</p>
      <T t={last.x_tex} />
      {last.D_tex && <T t={last.D_tex} />}
      {last.ratio && <p className="small">D<sub>2</sub>/D<sub>1</sub> = {last.ratio} (graphite: √3 ≈ 1.73){Math.abs(Number(last.ratio) / 1.732 - 1) > 0.06 ? ". Far from 1.73: check which ring is which and the edges." : "."}</p>}
      {r1?.report || r2?.report ? (
        <p className="calc-ok">✓ {r1?.report && <>d<sub>1</sub> = <b className="num">{r1.report}</b></>}{r1?.report && r2?.report && ", "}{r2?.report && <>d<sub>2</sub> = <b className="num">{r2.report}</b></>}</p>
      ) : <p className="calc-wait">With 3 voltages or more the app computes d<sub>1</sub> and d<sub>2</sub> here (5 recommended).</p>}
    </section>
  );
}

/** Last Run step: the result and the way to the worked sheet. */
export function resultPanel(r: EngineResult | null): ReactNode {
  const g = guideOf(r);
  const r1 = g?.rings["1"], r2 = g?.rings["2"];
  if (!g || (!r1 && !r2)) return <p className="calc-warn">Not enough data yet: the analysis needs at least 3 voltages with both rings measured (5 recommended).</p>;
  return (
    <section className="calc-panel" aria-live="polite">
      <p className="calc-title">Your result</p>
      {r1?.report && <p className="calc-big num">d<sub>1</sub> = {r1.report}</p>}
      {r2?.report && <p className="calc-big num">d<sub>2</sub> = {r2.report}</p>}
      <p className="small">Reference: d<sub>1</sub> = 2.13·10⁻¹⁰ m, d<sub>2</sub> = 1.23·10⁻¹⁰ m.</p>
      {g.plot && <Plot plot={g.plot} />}
      <p><button type="button" className="btn" onClick={() => go("exp/4/analysis")}>Step-by-step analysis →</button></p>
    </section>
  );
}

// --------------------------------------------------------------------------------- Analysis tab

function RingLsm({ k, r }: { k: "1" | "2"; r: Ring }) {
  return (
    <>
      <h4>Ring {k}: y = D<sub>{k}</sub></h4>
      <F t={r.tex.Sy} />
      <F t={r.tex.Sxy} />
      <p>Numerator and denominator (one calculator entry each), then the slope:</p>
      <F t={r.tex.num} />
      <F t={r.tex.den} />
      <F t={r.tex.m} />
      <p className="muted small">
        m<sub>{k}</sub> ≈ {r.m4} m·V<sup>1/2</sup>. It is kept with 7 digits here, because s<sub>ε</sub>² in the next step is a small difference of large numbers.
        (10<sup>−1/2</sup> = 1/√10 ≈ 0.3162278.) The line's intercept is b = (S<sub>y</sub> − m S<sub>x</sub>)/n = {r.b} cm. Eq. 4.8 predicts 0, so you can check it on your graph.
      </p>
    </>
  );
}

function RingUnc({ k, r }: { k: "1" | "2"; r: Ring }) {
  return (
    <>
      <h4>Ring {k}</h4>
      <F t={r.tex.Syy} />
      <p>The bracket term by term, then s<sub>ε</sub>² and s<sub>m</sub>:</p>
      <F t={r.tex.t12} />
      <F t={r.tex.t3} />
      {r.tex.se2 ? (
        <>
          <F t={r.tex.se2} />
          <F t={r.tex.sm!} />
        </>
      ) : <p className="calc-warn">The bracket came out {r.negative ? "negative" : "zero"}: the points lie (almost) exactly on a line and rounding dominates. Use the Results tab value.</p>}
    </>
  );
}

export function Exp4Analysis({ data, setData, result, pending }: AnalysisProps) {
  const g = guideOf(result);
  const field = (path: string, label: string, unit = "") => (
    <Field key={path} label={label} unit={unit} signed value={String(getPath(data, `graphical.${path}`) ?? "")}
      onChange={(v) => setData(setPath(data, `graphical.${path}`, v))} />
  );
  const rings = (["1", "2"] as const).filter((k) => g?.rings[k]);
  const r1 = g?.rings["1"], r2 = g?.rings["2"];
  const shared = rings.length === 2 ? g?.shared : true;
  return (
    <div className="ga">
      <p className="ga-intro">
        The guide's data analysis (§4.5), uncertainty (§4.6) and conclusions (§4.7), in the order of the final sheet: the table, one graph with both rings,
        the least-squares method (LSM) for each ring, then d<sub>1</sub>, d<sub>2</sub> and their uncertainties. Every number is shown inside its formula, so you can copy each line onto paper.
      </p>
      {!result ? (
        <p className="muted live-wait">{pending ? "Analysing…" : "Enter data first: the analysis appears as soon as the engine can run."}</p>
      ) : !g || g.rows.length === 0 ? (
        <p className="calc-warn">No readings yet. Fill the table in the Run tab (or the Data tab) and come back.</p>
      ) : (
        <>
          <GStep n="1" title="The table" guide="§4.4 step 5">
            <SheetTable g={g} />
            <p>U<sup>−1/2</sup> for each voltage, with <b>4 significant digits</b>:</p>
            {g.rows.map((r) => <F key={r.id} t={r.x_tex} excluded={r.excluded} />)}
            <p>Each diameter is the mean of the inner and outer edge, D = (inner + outer)/2:</p>
            {g.rows.filter((r) => r.D_tex).map((r) => <F key={r.id} t={r.D_tex} excluded={r.excluded} />)}
            <ul className="ga-tips">
              <li>The previous team wrote U<sup>−1/2</sup> with 2 decimals (0.58, 0.53, 0.47 …). That rounds by up to 1 % and adds scatter to the fit. Write 4 digits.</li>
              <li>The guide's table has no column for the means. Add a third column under each ring for them, as the sheet does.</li>
              {g.rows.some((r) => r.excluded) && <li>Struck-through rows are excluded (Data tab): they stay in the table but are left out of the fit.</li>}
            </ul>
          </GStep>

          <GStep n="2" title="Graph: D₁ and D₂ against U^(−1/2)" guide="§4.5">
            <p>Plot <b>D (cm)</b> on the vertical axis against <b>U<sup>−1/2</sup> (kV<sup>−1/2</sup>)</b> on the horizontal axis, both rings on the same sheet. By eq. 4.8 each ring gives a straight line. Write a legend under the graph, for example “Green: D<sub>1</sub> = f(U<sup>−1/2</sup>), Red: D<sub>2</sub> = f(U<sup>−1/2</sup>)”.</p>
            {g.graph && <Scales graph={g.graph} />}
            {g.plot && <Plot plot={g.plot} />}
            <p>With a ruler, draw <b>one straight line per ring</b> as close as possible to its points. If a point is far from its line, the guide says to repeat that measurement.</p>
            {rings.map((k) => (
              <p key={k} className="muted small">Check, ring {k}: the least-squares line passes through ({g.rings[k]!.check.x1}, {g.rings[k]!.check.y1}) and ({g.rings[k]!.check.x2}, {g.rings[k]!.check.y2}).</p>
            ))}
            {rings.length > 0 && (
              <details className="calc-more">
                <summary>Optional: d from the slope of your drawn line (graphical method)</summary>
                <p>Pick two points <b>on your line</b> (not data points), far apart, and read their coordinates (U<sup>−1/2</sup> in kV<sup>−1/2</sup>, D in cm):</p>
                {rings.map((k) => {
                  const gr = g.rings[k]!.graphical;
                  return (
                    <div key={k}>
                      <h4>Ring {k}</h4>
                      <div className="param-grid">
                        {field(`r${k}.x1`, "P₁ U^(−1/2)", "kV^(−½)")}{field(`r${k}.y1`, `P₁ D${k === "1" ? "₁" : "₂"}`, "cm")}
                        {field(`r${k}.x2`, "P₂ U^(−1/2)", "kV^(−½)")}{field(`r${k}.y2`, `P₂ D${k === "1" ? "₁" : "₂"}`, "cm")}
                      </div>
                      {gr?.bad ? <p className="calc-warn">The slope is not positive: check the points.</p> : gr?.tex ? (
                        <div className="calc">
                          <T t={gr.tex} />
                          <T t={gr.d_tex!} />
                          {gr.diff_pct && <p className="small">Least squares (step 5): d<sub>{k}</sub> = {g.rings[k]!.d}·10⁻¹⁰ m. Your line differs by {gr.diff_pct} %.</p>}
                        </div>
                      ) : <p className="calc-wait">Type both points: the app computes m = (y₂ − y₁)/(x₂ − x₁) and d = C/m here.</p>}
                    </div>
                  );
                })}
              </details>
            )}
          </GStep>

          {rings.length === 0 ? (
            <p className="calc-warn">The least-squares method needs at least 3 voltages per ring (5 recommended). Steps 3–6 appear when there are enough.</p>
          ) : (
            <>
              <GStep n="3" title="Slopes m₁, m₂ by the least-squares method" guide="§4.5 · Appendix B">
                <p>Eq. 4.8 with the guide's constant, for each ring:</p>
                <T t={String.raw`D=\frac{${g.C}\cdot10^{-10}}{d}\,U^{-1/2}\qquad D_1=m_1U^{-1/2},\ \ m_1=\frac{${g.C}\cdot10^{-10}}{d_1}\qquad D_2=m_2U^{-1/2},\ \ m_2=\frac{${g.C}\cdot10^{-10}}{d_2}`} />
                <T t={String.raw`m_1=\frac{n S_{xy_1}-S_xS_{y_1}}{n S_{xx}-S_x^2};\qquad m_2=\frac{n S_{xy_2}-S_xS_{y_2}}{n S_{xx}-S_x^2}`} />
                <p>
                  Here x = U<sup>−1/2</sup>, y = D and n = {(r1 ?? r2)!.n} voltages. In SI units 1 kV<sup>−1/2</sup> = 10<sup>−3/2</sup> V<sup>−1/2</sup> and 1 cm = 10<sup>−2</sup> m,
                  so the table's numbers go into the sums with those factors.
                  {shared ? " S_x and S_xx are the same for both rings:" : " The rings use different voltages here, so each ring has its own S_x and S_xx."}
                </p>
                {shared && (
                  <>
                    <F t={(r1 ?? r2)!.tex.Sx} />
                    <F t={(r1 ?? r2)!.tex.Sxx} />
                  </>
                )}
                {rings.map((k) => (
                  <div key={k}>
                    {!shared && <><F t={g.rings[k]!.tex.Sx} /><F t={g.rings[k]!.tex.Sxx} /></>}
                    <RingLsm k={k} r={g.rings[k]!} />
                  </div>
                ))}
                <p className="calc-warn small">
                  Keep every digit of the sums: they are exact. The previous team wrote S<sub>xy₂</sub> = 10.729 for 10.7285. That one rounding moved m<sub>2</sub> from 2.321 to 2.336 and
                  halved s<sub>m₂</sub>, because s<sub>ε</sub>² is a small difference of large numbers.
                </p>
              </GStep>

              <GStep n="4" title="Uncertainties of the slopes s_m₁, s_m₂" guide="§4.6 · Appendix B">
                <T t={String.raw`s_\varepsilon^2=\frac{1}{n(n-2)}\Big[n S_{yy}-S_y^2\qquad-m^2\,(n S_{xx}-S_x^2)\Big]`} />
                <T t={String.raw`s_m^2=\frac{n\,s_\varepsilon^2}{n S_{xx}-S_x^2}`} />
                {rings.map((k) => <RingUnc key={k} k={k} r={g.rings[k]!} />)}
              </GStep>

              <GStep n="5" title="Lattice spacings d₁, d₂ and their uncertainties" guide="§4.5 · §4.6">
                <p>From m = C/d, so d = C/m. The uncertainty comes from the propagation formula, with C = {g.C}·10⁻¹⁰ m²·V<sup>1/2</sup> taken as exact:</p>
                {rings.map((k) => {
                  const r = g.rings[k]!;
                  return r.tex.d ? (
                    <div key={k}>
                      <F t={r.tex.d} />
                      <F t={r.tex.sd!} />
                      <p className="calc-big">⇒</p>
                      <T t={r.tex.result!} />
                    </div>
                  ) : null;
                })}
                {g.C_scaled && <p className="muted small">L is not 13.5 cm, so the guide's 3.3·10⁻¹⁰ was scaled by L/13.5 cm: C = {g.C}·10⁻¹⁰.</p>}
              </GStep>

              <GStep n="6" title="Rounding and conclusions" guide="§4.7">
                <ol>
                  <li>Round each uncertainty to <b>1 significant digit</b> (2 if the first digit is 1).</li>
                  <li>Round d to the <b>same decimal place</b> as its uncertainty.</li>
                </ol>
                {rings.map((k) => {
                  const r = g.rings[k]!;
                  return r.sd ? <p key={k}>s<sub>d{k === "1" ? "₁" : "₂"}</sub> = {r.sd} → <b className="num">{r.sd_r}</b>, d<sub>{k}</sub> = {r.d} → <b className="num">{r.d_r}</b> (·10⁻¹⁰ m)</p> : null;
                })}
                <div className="table-scroll">
                  <table className="rich-table num">
                    <thead><tr><th>d<sub>1</sub> (10⁻¹⁰ m)</th><th>Uncertainty of d<sub>1</sub> (10⁻¹⁰ m)</th><th>d<sub>2</sub> (10⁻¹⁰ m)</th><th>Uncertainty of d<sub>2</sub> (10⁻¹⁰ m)</th></tr></thead>
                    <tbody><tr><td>{r1?.d_r ?? "—"}</td><td>{r1?.sd_r ?? "—"}</td><td>{r2?.d_r ?? "—"}</td><td>{r2?.sd_r ?? "—"}</td></tr></tbody>
                  </table>
                </div>
                {rings.map((k) => {
                  const r = g.rings[k]!;
                  return r.ref ? (
                    <p key={k}>
                      d<sub>{k}</sub>: guide value {r.ref}·10⁻¹⁰ m. Yours differs by {r.dev_pct} %
                      {r.z ? `, which is ${r.z} standard uncertainties${Number(r.z) <= 2 ? " → compatible." : " → more than 2σ: not compatible within the slope uncertainty alone."}` : "."}
                    </p>
                  ) : null;
                })}
                {g.d_ratio && <p>d<sub>1</sub>/d<sub>2</sub> = {g.d_ratio} (graphite: √3 ≈ 1.73, because d<sub>1</sub> = a√3/2 and d<sub>2</sub> = a/2).</p>}
                <p className="muted small">
                  If d is off by more than 2σ, look at the intercepts in step 3. A clearly non-zero intercept means a systematic offset in the diameters, for example edges read
                  differently or parallax through the curved glass. The free-intercept fit then absorbs part of the slope. The small-angle formula eq. 4.5 also makes d slightly too small for large rings (Q5).
                </p>
                <p className="muted small">
                  The Results tab computes the same fit without rounding anything in between, with C = 2Lh/√(2mₑe) from the selected constants
                  (d<sub>1</sub> = {result.values?.d1?.report ?? "—"}, d<sub>2</sub> = {result.values?.d2?.report ?? "—"}). The 3.3·10⁻¹⁰ of eq. 4.8 is rounded, so the two can differ by about 0.3 % before rounding.
                </p>
              </GStep>
            </>
          )}
        </>
      )}
    </div>
  );
}
