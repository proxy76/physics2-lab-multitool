"""Experiment 4 — Electron diffraction by polycrystalline graphite.

D = (2Lh/√(2mₑe))·U^(−1/2)/d = C·U^(−1/2)/d (4.7/4.8). Least squares of D (m) vs U^(−1/2) (V^(−1/2)) per ring:
slope k ⇒ d = C/k, σ_d = d·s_k/k (C exact). Cross-checks: through-origin fit, and Q7's U = (C²/d²)·D⁻².
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation, localcontext

from mpmath import asin, atan, mpf, sin, sqrt

from .. import linfit
from ..constants import GRAPHITE_D, graphite_C
from ..parse import ParseError, is_blank, parse_number, parse_optional
from ..result import Result, cell, cell_val_unc, num
from ..rounding import fmt_sig, round_report, tex_sig as t
from .common import as_read, compare, fit_plot, fit_values, fit_warnings, series_line, series_points
from .exp3 import _D, _e, _graph, _p, _points, _rsig, _s, _slope, _sum_tex, _sums

SQRT3 = sqrt(3)

# ------------------------------------------------------------------------------------------------
# The worked sheet (Analysis tab), laid out like the team's final sheet (Team 4, photos 2026-12-07):
# table U | U^(−1/2) | D₁ inner/outer/mean | D₂ inner/outer/mean, one graph with both rings, then the
# LSM of D = m·U^(−1/2) per ring (S_x, S_xx, S_y, S_xy, m, S_yy, s_ε², s_m) and d = C/m, σ_d = C·s_m/m².
# Sheet units: U in kV, U^(−1/2) in kV^(−1/2) = 10^(−3/2) V^(−1/2), D in cm = 10⁻² m, so m comes out as
# (num/den)·10^(−1/2) m·V^½. C = 3.3·10⁻¹⁰ (eq. 4.8, L = 13.5 cm), as written on the sheet.
# Every written number is its formula applied to the numbers written before it (exact decimals).
# ------------------------------------------------------------------------------------------------

REF = {"1": Decimal("2.13"), "2": Decimal("1.23")}  # 10⁻¹⁰ m (guide §4.7)


def _sci(d: Decimal, n: int) -> tuple[Decimal, int]:
    """``d`` = mantissa·10^exp with the mantissa rounded to ``n`` significant digits, 1 ≤ |mantissa| < 10."""
    r = _rsig(d, n)
    e = r.adjusted()
    return r.scaleb(-e), e


def _sci_tex(d: Decimal, n: int) -> str:
    m, e = _sci(d, n)
    return _s(m, True) if e == 0 else rf"{_s(m, True)}\cdot10^{{{e}}}"


def _ring_sheet(ring: str, xs: list[Decimal], ys: list[Decimal], C: Decimal) -> dict | None:
    """LSM of D (cm) against U^(−1/2) (kV^(−1/2)) as on the sheet. C is the mantissa of C·10⁻¹⁰ m²·V^½."""
    n = len(xs)
    S = _sums(xs, ys)
    num_ = n * S["Sxy"] - S["Sx"] * S["Sy"]
    den = n * S["Sxx"] - S["Sx"] ** 2
    if den == 0 or num_ == 0:
        return None
    T = lambda d: _e(d, True)  # noqa: E731  exact sums
    W = lambda d: _s(d, True)  # noqa: E731  written values
    k = ring
    s10 = Decimal(1) / Decimal(10).sqrt()  # 10^(−1/2)
    q = _rsig(num_ / den, 7)  # cm·kV^½
    m = _rsig(num_ / den * s10, 7)  # m·V^½ (7 digits: s_ε² below is a small difference of large numbers)
    b = ((S["Sy"] - num_ / den * S["Sx"]) / n).quantize(Decimal("0.001"))  # intercept, cm (eq. 4.8: 0)
    # s_ε² = [n S_yy − S_y² − m²(n S_xx − S_x²)]/(n(n − 2)), all in 10⁻⁴ m²
    t12 = n * S["Syy"] - S["Sy"] ** 2
    t3 = _rsig(m * m * den * 10, 8)  # m²·den·10⁻³ m² = m²·den·10 ·10⁻⁴ m²
    br = t12 - t3
    out = {
        "n": n, "Sx": _e(S["Sx"]), "Sxx": _e(S["Sxx"]), "Sy": _e(S["Sy"]), "Sxy": _e(S["Sxy"]), "Syy": _e(S["Syy"]),
        "_slope": num_ / den, "_b": (S["Sy"] - num_ / den * S["Sx"]) / n,
        "num": _e(num_), "den": _e(den), "q": _s(q), "m": _s(m), "m4": _s(_rsig(m, 4)), "b": _s(b), "bracket": _e(br), "negative": bool(br < 0),
        "check": {"x1": _s(min(xs)), "y1": _s(_rsig(num_ / den * min(xs) + (S["Sy"] - num_ / den * S["Sx"]) / n, 4)),
                  "x2": _s(max(xs)), "y2": _s(_rsig(num_ / den * max(xs) + (S["Sy"] - num_ / den * S["Sx"]) / n, 4))},
        "tex": {
            "Sx": _sum_tex("S_x", [W(x) for x in xs], 3, "10^{-3/2}", T(S["Sx"]), "V^{-1/2}"),
            "Sxx": _sum_tex("S_{xx}", [rf"{W(x)}^2" for x in xs], 3, "10^{-3}", T(S["Sxx"]), "V^{-1}"),
            "Sy": _sum_tex(rf"S_{{y_{k}}}", [W(y) for y in ys], 3, "10^{-2}", T(S["Sy"]), "m"),
            "Sxy": _sum_tex(rf"S_{{xy_{k}}}", [rf"{W(x)}\cdot{W(y)}" for x, y in zip(xs, ys)], 2, "10^{-7/2}", T(S["Sxy"]), r"m\,V^{-1/2}"),
            "Syy": _sum_tex(rf"S_{{y_{k}y_{k}}}", [rf"{W(y)}^2" for y in ys], 3, "10^{-4}", T(S["Syy"]), "m^2"),
            "num": rf"n S_{{xy_{k}}}-S_xS_{{y_{k}}}\qquad={n}\cdot{T(S['Sxy'])}-{T(S['Sx'])}\cdot{T(S['Sy'])}\qquad={T(num_)}\cdot10^{{-7/2}}\ \mathrm{{m\,V^{{-1/2}}}}",
            "den": rf"n S_{{xx}}-S_x^2\qquad={n}\cdot{T(S['Sxx'])}-{T(S['Sx'])}^2\qquad={T(den)}\cdot10^{{-3}}\ \mathrm{{V^{{-1}}}}",
            "m": rf"m_{k}=\frac{{{T(num_)}\cdot10^{{-7/2}}}}{{{T(den)}\cdot10^{{-3}}}}\qquad\approx{_s(q, True)}\cdot10^{{-1/2}}\qquad\approx{_s(m, True)}\ \mathrm{{m\,V^{{1/2}}}}",
            "t12": rf"n S_{{y_{k}y_{k}}}-S_{{y_{k}}}^2\qquad=({n}\cdot{T(S['Syy'])}-{T(S['Sy'])}^2)\cdot10^{{-4}}\qquad={T(t12)}\cdot10^{{-4}}\ \mathrm{{m^2}}",
            "t3": rf"m_{k}^2(n S_{{xx}}-S_x^2)\qquad={_s(m, True)}^2\cdot{T(den)}\cdot10^{{-3}}\qquad\approx{T(t3)}\cdot10^{{-4}}\ \mathrm{{m^2}}",
        },
    }
    if n > 2 and br > 0:
        se2 = _rsig(br.scaleb(-4) / (n * (n - 2)), 3)  # m²
        sm2 = _rsig(n * se2 / den.scaleb(-3), 4)  # m²·V
        sm = _rsig(sm2.sqrt(), 3)  # m·V^½
        d = _rsig(C / m, 4)  # 10⁻¹⁰ m
        sd = _rsig(C / (m * m) * sm, 3)
        rr = round_report(d, sd)
        out.update({"se2": _sci_tex(se2, 3), "sm": _s(sm), "d": _s(d), "sd": _s(sd),
                    "d_r": rr.value_mant if not rr.exponent else None, "sd_r": rr.unc_mant if not rr.exponent else None,
                    "report": f"({rr.value_mant} ± {rr.unc_mant})·10⁻¹⁰ m" if not rr.exponent else rr.text("·10⁻¹⁰ m"),
                    "ref": _s(REF[k]), "dev_pct": fmt_sig((d - REF[k]) / REF[k] * 100, 2), "z": fmt_sig(abs(d - REF[k]) / sd, 2) if sd else None})
        Ct = _s(C, True)
        out["tex"].update({
            "se2": rf"[\ \dots\ ]={T(t12)}\cdot10^{{-4}}\qquad -{T(t3)}\cdot10^{{-4}}\qquad={T(br)}\cdot10^{{-4}}\ \mathrm{{m^2}}"
                   rf"\qquad s_{{\varepsilon_{k}}}^2=\frac{{{T(br)}\cdot10^{{-4}}}}{{{n}({n}-2)}}\qquad\approx{_sci_tex(se2, 3)}\ \mathrm{{m^2}}",
            "sm": rf"s_{{m_{k}}}^2=\frac{{n\,s_{{\varepsilon_{k}}}^2}}{{n S_{{xx}}-S_x^2}}\qquad=\frac{{{n}\cdot{_sci_tex(se2, 3)}}}{{{T(den)}\cdot10^{{-3}}}}"
                  rf"\qquad\approx{_sci_tex(sm2, 4)}\ \mathrm{{m^2\,V}}\qquad\Rightarrow\ s_{{m_{k}}}=\sqrt{{{_sci_tex(sm2, 4)}}}\qquad\approx{_s(sm, True)}\ \mathrm{{m\,V^{{1/2}}}}",
            "d": rf"m_{k}=\frac{{{Ct}\cdot10^{{-10}}}}{{d_{k}}}\ \Rightarrow\ d_{k}=\frac{{{Ct}\cdot10^{{-10}}}}{{m_{k}}}\qquad=\frac{{{Ct}\cdot10^{{-10}}}}{{{_s(m, True)}}}"
                 rf"\qquad\approx{_s(d, True)}\cdot10^{{-10}}\ \mathrm{{m}}",
            "sd": rf"s_{{d_{k}}}=\left|\frac{{\partial d_{k}}}{{\partial m_{k}}}\right|s_{{m_{k}}}=\frac{{{Ct}\cdot10^{{-10}}}}{{m_{k}^2}}\,s_{{m_{k}}}"
                  rf"\qquad=\frac{{{Ct}\cdot10^{{-10}}}}{{{_s(m, True)}^2}}\cdot{_s(sm, True)}\qquad\approx{_s(sd, True)}\cdot10^{{-10}}\ \mathrm{{m}}",
            "result": rf"d_{k}=({rr.value_mant}\pm{rr.unc_mant})\cdot10^{{-10}}\ \mathrm{{m}}" if not rr.exponent else rf"d_{k}={rr.latex('m')}",
        })
    return out


def _ring_graphical(gr: dict, ring: str, C: Decimal, d_lsm: str | None) -> dict | None:
    P = _points(gr, "", f"graphical.r{ring}")
    if P is None:
        return None
    x1, y1, x2, y2 = P
    with localcontext() as ctx:
        ctx.prec = 60
        q = _rsig(_slope(P), 4)  # cm·kV^½
        m = _rsig(q / Decimal(10).sqrt(), 4)
        if m <= 0:
            return {"bad": True}
        d = _rsig(C / m, 4)
    g = {"m": _s(m), "d": _s(d),
         "tex": rf"m_{ring}=\frac{{y_2-y_1}}{{x_2-x_1}}\qquad=\frac{{{_e(y2, True)}-{_p(_e(y1, True))}}}{{{_e(x2, True)}-{_p(_e(x1, True))}}}\cdot10^{{-1/2}}"
                rf"\qquad\approx{_s(q, True)}\cdot10^{{-1/2}}\approx{_s(m, True)}\ \mathrm{{m\,V^{{1/2}}}}",
         "d_tex": rf"d_{ring}=\frac{{{_s(C, True)}\cdot10^{{-10}}}}{{{_s(m, True)}}}\approx{_s(d, True)}\cdot10^{{-10}}\ \mathrm{{m}}"}
    if d_lsm:
        g["diff_pct"] = fmt_sig(abs(d - Decimal(d_lsm)) / Decimal(d_lsm) * 100, 2)
    return g


def _sheet(params: dict, L_cm, U_unit: str, D_unit: str) -> dict:
    out: dict = {"rows": [], "stage": 0, "rings": {}}
    with localcontext() as ctx:
        ctx.prec = 60
        C = Decimal("3.3") if L_cm == mpf("13.5") else _rsig(Decimal("3.3") * Decimal(str(L_cm)) / Decimal("13.5"), 3)
        out["C"] = _s(C)
        out["C_scaled"] = bool(L_cm != mpf("13.5"))
        uf = Decimal(1) if U_unit == "kV" else Decimal("0.001")
        df = Decimal(1) if D_unit == "cm" else Decimal("0.1")
        rows = []
        for i, r in enumerate(params.get("rows") or []):
            if is_blank(r.get("U")):
                continue
            Uk = _D(r.get("U")) * uf
            x = _rsig(1 / Uk.sqrt(), 4)
            row = {"id": r.get("id", str(i)), "U": _e(Uk), "x": _s(x), "excluded": bool(r.get("excluded")), "_x": x,
                   "x_tex": rf"U={_e(Uk, True)}\ \mathrm{{kV}}:\qquad U^{{-1/2}}=\frac{{1}}{{\sqrt{{{_e(Uk, True)}}}}}\approx{_s(x, True)}\ \mathrm{{kV^{{-1/2}}}}"}
            parts = []
            for k in ("1", "2"):
                a, bb = (None if is_blank(r.get(f"d{k}_{s}")) else _D(r.get(f"d{k}_{s}")) * df for s in ("in", "out"))
                row[f"d{k}_in"] = _e(a) if a is not None else ""
                row[f"d{k}_out"] = _e(bb) if bb is not None else ""
                if a is not None and bb is not None:
                    D = (a + bb) / 2
                    parts.append(rf"D_{k}=\frac{{{_e(a, True)}+{_e(bb, True)}}}{{2}}={_e(D, True)}")
                else:
                    D = a if a is not None else bb
                row[f"D{k}"] = _e(D) if D is not None else ""
                row[f"_D{k}"] = D
            if row["_D1"] and row["_D2"]:
                row["ratio"] = _s(_rsig(row["_D2"] / row["_D1"], 3))
            row["D_tex"] = rf"U={_e(Uk, True)}\ \mathrm{{kV}}:\ \ " + r"\qquad ".join(parts) + r"\ \mathrm{cm}" if parts else ""
            rows.append(row)
        out["rows"] = [{kk: v for kk, v in r.items() if not kk.startswith("_")} for r in rows]
        if not rows:
            return out
        out["stage"] = 1
        gr = params.get("graphical") or {}
        all_x, all_y, series = [], [], []
        for k in ("1", "2"):
            use = [r for r in rows if r[f"_D{k}"] and not r["excluded"]]
            all_x += [r["_x"] for r in use]
            all_y += [r[f"_D{k}"] for r in use]
            if len(use) < 3:
                continue
            xs, ys = [r["_x"] for r in use], [r[f"_D{k}"] for r in use]
            rs = _ring_sheet(k, xs, ys, C)
            if rs is None:
                continue
            rs["ids"] = [r["id"] for r in use]
            g = _ring_graphical(gr.get(f"r{k}") or {}, k, C, rs.get("d"))
            if g:
                rs["graphical"] = g
            out["rings"][k] = rs
            # the sheet's graph (table units): points and the LSM line of each ring
            sub = "₁" if k == "1" else "₂"
            qq, bb = mpf(str(rs.pop("_slope"))), mpf(str(rs.pop("_b")))
            lo, hi = mpf(str(min(xs))), mpf(str(max(xs)))
            pad = (hi - lo) * mpf("0.08")
            series.append(series_points(f"D{sub}", [mpf(str(v)) for v in xs], [mpf(str(v)) for v in ys], ids=rs["ids"]))
            series.append(series_line(f"D{sub} least squares", lambda v, qq=qq, bb=bb: qq * v + bb, lo - pad, hi + pad))
        if out["rings"]:
            out["stage"] = 2
        if all_x:
            gph = _graph(all_x, all_y)
            if gph:
                gph["points"] = [{"x": r["x"], "D1": r["D1"], "D2": r["D2"]} for r in rows if not r["excluded"]]
                out["graph"] = gph
        if series:
            out["plot"] = {"id": "sheet", "title": "D₁ and D₂ vs U^(−1/2) (sheet units)", "x": {"label": "U^(−1/2)", "unit": "kV^(−½)"},
                           "y": {"label": "D", "unit": "cm"}, "series": series}
        if "1" in out["rings"] and "2" in out["rings"]:
            r1, r2 = out["rings"]["1"], out["rings"]["2"]
            out["shared"] = r1["ids"] == r2["ids"]
            if r1.get("d") and r2.get("d"):
                out["d_ratio"] = _s(_rsig(Decimal(r1["d"]) / Decimal(r2["d"]), 3))
    return out


def lam_nonrel(U, k):
    return k["h"] / sqrt(2 * k["me"] * k["e"] * U)


def lam_rel(U, k):
    return k["h"] / sqrt(2 * k["me"] * k["e"] * U * (1 + k["e"] * U / (2 * k["me"] * k["c"] ** 2)))


def analyze(params: dict, k: dict, options: dict) -> dict:
    res = Result(round_up=options.get("round_up", False))
    thr = mpf(str(options.get("outlier_threshold", "2.5")))
    L_cm = parse_number(params.get("L") or "13.5", "L")
    L = L_cm / 100
    U_unit = params.get("U_unit", "kV")
    Uf = {"kV": mpf(1000), "V": mpf(1)}.get(U_unit)
    D_unit = params.get("D_unit", "cm")
    Df = {"cm": mpf("0.01"), "mm": mpf("0.001")}.get(D_unit)
    if Uf is None or Df is None:
        raise ParseError("Units: U in kV or V, D in cm or mm", field="units")
    C = graphite_C(k, L) if params.get("C_mode") != "guide" else mpf("3.3e-10") * L / mpf("0.135")
    res.value("C", C, None, "m·V^½", "C = 2Lh/√(2mₑe)", sig=6, group="constants")
    res.step("Constant of eq. 4.7", r"C=\frac{2Lh}{\sqrt{2m_e e}}", rf"C=\frac{{2\cdot{t(L)}\cdot{t(k['h'], 9)}}}{{\sqrt{{2\cdot{t(k['me'], 9)}\cdot{t(k['e'], 9)}}}}}",
             rf"{t(C)}\ \mathrm{{m\,V^{{1/2}}}}\ (\text{{guide: }}3.3\times10^{{-10}})")

    pts, trows = [], []
    for i, r in enumerate(params.get("rows") or []):
        if is_blank(r.get("U")):
            continue
        U = parse_number(r.get("U"), f"rows[{i}].U") * Uf
        if U <= 0:
            raise ParseError("U must be positive", field=f"rows[{i}].U")
        if U > 5000:
            res.warn("hv", f"Row {i + 1}: U = {fmt_sig(U / 1000, 3)} kV exceeds 5 kV — X-ray hazard. Never exceed 5 kV.")
        vals = {}
        for key in ("d1_in", "d1_out", "d2_in", "d2_out"):
            vals[key] = parse_optional(r.get(key), f"rows[{i}].{key}")
        D1 = _ring(vals["d1_in"], vals["d1_out"])
        D2 = _ring(vals["d2_in"], vals["d2_out"])
        p = {"id": r.get("id", str(i)), "i": i, "U": U, "x": 1 / sqrt(U), "D1": D1 * Df if D1 else None, "D2": D2 * Df if D2 else None,
             "excluded": bool(r.get("excluded"))}
        ratio = D2 / D1 if (D1 and D2) else None
        if ratio is not None and abs(ratio / SQRT3 - 1) > mpf("0.06"):
            res.warn("ratio", f"Row {i + 1}: D₂/D₁ = {fmt_sig(ratio, 3)} (expected ≈ √3 = 1.73) — check which ring is which / the edges.")
        for ring, Dv in (("D1", p["D1"]), ("D2", p["D2"])):
            if Dv and Dv / (2 * L) > mpf("0.15"):
                res.info("approx", f"Row {i + 1}: {ring} = {fmt_sig(Dv * 100, 3)} cm — the small-angle chain of eq. 4.5 is off by ≈ "
                         f"{fmt_sig(_approx_error(Dv, L) * 100, 2)} % here (Q5).")
        pts.append(p)
        rd = {key: as_read(r.get(key), vals[key]) for key in ("d1_in", "d1_out", "d2_in", "d2_out")}
        trows.append({"id": p["id"], "U": as_read(r.get("U"), U / Uf), "x": cell(p["x"], None, 6),
                      "d1_in": rd["d1_in"], "d1_out": rd["d1_out"], "D1": _c(D1), "d2_in": rd["d2_in"], "d2_out": rd["d2_out"], "D2": _c(D2),
                      "ratio": fmt_sig(ratio, 4) if ratio else "", "excluded": p["excluded"]})
    try:
        res.extra["guide"] = _sheet(params, L_cm, U_unit, D_unit)
    except (ArithmeticError, InvalidOperation):  # pragma: no cover - degenerate input; the main path reports it
        res.extra["guide"] = {"rows": [], "stage": 0, "rings": {}}
    res.table("data", "Data table (guide §4.4)", [{"key": "U", "label": "U", "unit": U_unit}, {"key": "x", "label": "U^(−1/2)", "unit": "V^(−½)"},
              {"key": "d1_in", "label": "D₁ inner", "unit": D_unit}, {"key": "d1_out", "label": "D₁ outer", "unit": D_unit}, {"key": "D1", "label": "D₁", "unit": D_unit},
              {"key": "d2_in", "label": "D₂ inner", "unit": D_unit}, {"key": "d2_out", "label": "D₂ outer", "unit": D_unit}, {"key": "D2", "label": "D₂", "unit": D_unit},
              {"key": "ratio", "label": "D₂/D₁ (≈1.73)", "unit": ""}], trows, note="D = (inner + outer)/2. Live check: D₂/D₁ ≈ √3 for graphite.")

    flags = res.extra.setdefault("flags", {})
    concl = {}
    plot_series = []
    for ring, ref_key in (("D1", "d1"), ("D2", "d2")):
        sub = "₁" if ring == "D1" else "₂"  # D₁/d₁ in labels and plots (SVG text cannot use <sub>)
        use = [p for p in pts if p[ring] and not p["excluded"]]
        if len(use) < 3:
            res.info("need_rows", f"Ring {ring[1]}: at least 3 voltages are needed for the fit (≥ 5 recommended).")
            continue
        ids = [p["id"] for p in use]
        labels = [f"U = {fmt_sig(p['U'] / 1000, 3)} kV" for p in use]
        f = linfit.ols([p["x"] for p in use], [p[ring] for p in use])
        fit_warnings(res, f, ids, labels, thr, f"Ring {ring[1]}")
        fit_values(res, f"{ref_key}.fit", f, "m·V^½", "m", group=f"ring {ring[1]} fit")
        kk, sk = f.a, f.s_a
        d, sd = C / kk, C / kk * sk / kk
        res.value(ref_key, d, sd, "m", f"d{sub} (least squares)", group="results")
        res.steps_from(linfit.steps(f, "U^(−1/2) (V^(−1/2))", f"D{sub} (m)"), f"Ring {ring[1]}")
        res.step(f"Ring {ring[1]}: lattice spacing", r"d=\frac{C}{k},\quad \sigma_d=d\,\frac{s_k}{k}",
                 rf"d=\frac{{{t(C)}}}{{{t(kk)}}}", rf"d_{ring[1]}={t(d)}\pm{t(sd, 3)}\ \mathrm{{m}}")
        zb = abs(f.b) / f.s_b if f.s_b > 0 else None
        if zb is not None and zb > 2:
            res.info("intercept", f"Ring {ring[1]}: intercept {fmt_sig(f.b * 100, 3)} cm differs from 0 by {fmt_sig(zb, 2)} σ (eq. 4.8 predicts 0; systematic edge/parallax offset?).")
        fo = linfit.origin([p["x"] for p in use], [p[ring] for p in use])
        res.value(f"adv.{ref_key}_origin", C / fo.a, C / fo.a * fo.s_a / fo.a, "m", f"d{sub} from fit through the origin", group="advanced")
        # Q7: U = (C²/d²)·D⁻²
        fq = linfit.ols([1 / p[ring] ** 2 for p in use], [p["U"] for p in use])
        m, sm = fq.a, fq.s_a
        if m > 0:
            dq = C / sqrt(m)
            res.value(f"adv.{ref_key}_q7", dq, dq * sm / (2 * m), "m", f"d{sub} from Q7 linearisation U vs D⁻² (d = C/√m)", group="advanced")
        # exact geometry + relativistic per point
        dex = []
        for p in use:
            theta = atan(p[ring] / (2 * L)) / 2
            dex.append(lam_rel(p["U"], k) / (2 * sin(theta)))
        mean_ex = sum(dex) / len(dex)
        res.value(f"adv.{ref_key}_exact", mean_ex, None, "m", f"d{sub}: exact geometry + relativistic λ, mean of points", sig=4, group="advanced")
        compare(res, ref_key, d, sd, mpf(GRAPHITE_D[ref_key]), None, "m", f"d{sub} vs {GRAPHITE_D[ref_key]} m (guide §4.7)")
        concl[ref_key] = (d, sd)
        p_ = fit_plot(f"fit.{ring}", f"D{sub} vs U^(−1/2)", {"label": "U^(−1/2)", "unit": "V^(−½)"}, {"label": f"D{sub}", "unit": "m"}, f, None, ids, labels, flags,
                      name=f"D{sub}", line_name=f"D{sub} fit", x_from=0)
        res.plot(p_)
        plot_series.append(series_points(f"D{sub}", [p["x"] for p in use], [p[ring] for p in use], ids=ids))
        plot_series.append(series_line(f"D{sub} fit", f.predict, 0, max(p["x"] for p in use) * mpf("1.05")))
    if plot_series:
        res.plot({"id": "both", "title": "D₁ and D₂ vs U^(−1/2)", "x": {"label": "U^(−1/2)", "unit": "V^(−½)"}, "y": {"label": "D", "unit": "m"},
                  "series": plot_series, "xZero": True, "yZero": True})
    if concl:
        row = {}
        for key in ("d1", "d2"):
            if key in concl:
                row[key], row[f"s{key}"] = cell_val_unc(*concl[key])
        res.table("conclusions", "Conclusions (guide §4.7)", [{"key": "d1", "label": "d₁", "unit": "m"}, {"key": "sd1", "label": "Uncertainty of d₁", "unit": "m"},
                  {"key": "d2", "label": "d₂", "unit": "m"}, {"key": "sd2", "label": "Uncertainty of d₂", "unit": "m"}], [row])
    if "d1" in concl and "d2" in concl:
        r12 = concl["d1"][0] / concl["d2"][0]
        res.value("d1_d2", r12, None, "", "d₁/d₂ (graphite: √3 = 1.732)", sig=4, group="results")
    # expected ring sizes for each measured U (helps recognise the rings)
    res.extra["expected"] = [{"U_kV": fmt_sig(p["U"] / 1000, 3), "D1_cm": fmt_sig(C / mpf(GRAPHITE_D["d1"]) * p["x"] * 100, 3),
                              "D2_cm": fmt_sig(C / mpf(GRAPHITE_D["d2"]) * p["x"] * 100, 3)} for p in pts]
    return res.to_json()


def _ring(a, b):
    if a is not None and b is not None:
        if b < a:
            raise ParseError("Outer diameter must be ≥ inner diameter", field="d_out")
        return (a + b) / 2
    return a if a is not None else b


def _c(v):
    return cell(v, None, 5) if v is not None else ""


def _approx_error(D, L):
    """Relative error of D/(2L) ≈ 2 sin θ (eq. 4.5) — Q5."""
    two_theta = atan(D / (2 * L))
    return D / (2 * L) / (2 * sin(two_theta / 2)) - 1


def expected_D(U, d, k, L=mpf("0.135")):
    return graphite_C(k, L) / d / sqrt(U)
