# Build status and handoff

Last updated: 2026-11-23. Read this first when resuming.

## Where things stand

Brief milestones M0–M4 are complete, and most of M5 (device QA) is done. Everything below is committed on `main` and **not pushed**.

| Area | State |
|---|---|
| Engine (`engine/`) | Exp 3–7 pipelines, G1–G8 tools. Tests passing: fast suite (`-m "not slow"`), slow 1000-trial coverage tests (`-m slow`), Pyodide smoke test (`npm run test:pyodide`). |
| Web app (`web/`) | All screens built. Visual QA done on phone screenshots (dark theme for all screens, plus dark-room and light). |
| Unit tests | Vitest suite, 55 tests (`npm test`). Includes a check that every guide/answer formula compiles in KaTeX. |
| e2e | Playwright suite, 24 tests (12 per phone project; `npm run build && npm run e2e`), all passing. Covers offline mode, persistence, share link, Run-screen entry, overflow, tap targets, plot export and the CSP. It also passes against the real Caddy config (`BASE_URL=http://localhost:8088/`), and twice over with `--repeat-each 2` (48/48). The airplane-mode test needs up to about 2.5 min under parallel load, so it has its own 4-minute budget. |
| Deploy | `deploy/Caddyfile` (validated with Caddy 2.11.7), `nginx.conf`, `Dockerfile`, `deploy.sh setup` / `deploy.sh`. The Docker image has **not** been built locally (Docker Desktop was not running). CI builds it. |
| CI | `.github/workflows/ci.yml` (engine on 3.12 and 3.14; web unit/build/Pyodide/e2e on preview and Caddy; Docker build and smoke test). It has **never run**: the repo has not been pushed since it was added. |
| Lighthouse (mobile, against Caddy) | Performance 96 (91–96 across runs), Accessibility 100, Best practices 100, PWA 100 (Lighthouse 11). SEO is 63 by design: `robots.txt` disallows indexing for a private team site. |

## Notable changes in the 2026-10-05 session

- Fixed a crash on every experiment page (React #185, an unstable `useAppState` selector).
- Display math in the answers was broken because `\frac` and `\nu` in plain template literals became control characters. Answers now use `String.raw`, and a test guards against a repeat.
- Exp 5 outlier flags now follow D22: no "re-measure?" prompt on near slots; mistakes are flagged against the exact model using the known Poisson σ.
- Tables echo readings exactly as typed; subscripts render; nothing scrolls sideways on phones; fixed-column labels are fixed.
- The full-precision view (tap a result) uses the "digits" setting.
- Bundle: 846 kB became 389 kB main (128 kB gzipped). `react-dom/server` was removed and KaTeX loads lazily.
- Startup order: a static first-paint shell in `index.html`, the engine warms on idle, and the service worker registers on `load`.
- The CSP moved the theme bootstrap out of `index.html`. The theme is now applied at the top of `main.tsx`.
- 2026-10-06: the suspected e2e regression was a test time budget, not an app bug: the offline result was on screen when the 120 s timeout hit under load. Exp 4 labels and plots now use D₁/D₂ and d₁/d₂.
- 2026-10-06, step-by-step walk-through of all 43 Run steps and 5 cheat cards (emulated phone), fixes:
  - Exp 7 step 7 scrolled sideways (its live table widened a grid column). All single-column grids now use `minmax(0, 1fr)`, and the e2e overflow test now checks every Run step.
  - Step titles, safety, "You should see", "If" and "Meanwhile" text, verify items and cheat cards render subscripts and formatting (`N_b` → N<sub>b</sub>).
  - Timer buttons are labelled in seconds, as the guide and the counters are ("Start 600 s timer (10 min)", not "10:00").
  - "How" texts that mix a paragraph, a list and a closing line render as a real list (Exp 7 A–E).
  - Exp 6: example data fills the shared x = 0 spectrum, and the step explains how it is reused for all three materials.

## 2026-10-12: Exp 6 beginner guide and Analysis tab

- Exp 6 Run steps were rewritten as 17 beginner steps. "How" opens by default (`RunStep.expanded`). A "What goes in each box" list (`RunStep.cells`) explains each input. Each material has a measuring-loop step and a "done" step.
- Live "the app calculated" panels (`RunStep.panel`) show Area = ½(R−L)H, Area/t and ln(Area/t) with the row's numbers, plus the ×e check and, on the "done" steps, μ with the plot.
- New rows pre-fill L and R from the previous spectrum, or from the x = 0 spectrum for the first row (`Entry.carry`).
- New **Analysis** tab (`ExperimentDef.analysis`, Exp 6 only, `#/exp/6/analysis/<Al|Fe|Pb>`). It covers §6.5–6.7 for one material at a time from that table alone: Q1, the completed table with worked cells, millimetre-paper scales and points, graphical μ (inputs moved here from Results), the least-squares sums table and Appendix B formulas, rounding, the conclusions row, NIST and Q6.
- The engine provides it all as `extra.guide[sym]` (`exp6._guide_material` / `_guide_fit`). `linfit.steps` now brackets a negative slope ("−(−0.2)").
- `npm run walkthrough` now opens only collapsed "How" sections.
- e2e: on this machine the default parallel workers starve Pyodide on the android project (stuck at "Starting Python"). Run `npx playwright test --workers=2`: 26/26 pass.

## 2026-10-13: Exp 6 uses A₀/A(x), no time column (professor's change)

- Every spectrum is measured for a fixed 100 s, so time is no longer recorded: the t column, `t_default` and `zero.t` are gone and the timers are 100 s.
- Table: Area A(x), A₀/A(x) and y = ln(A₀/A(x)), where A₀ is the area at x = 0 (the mean if x = 0 was measured more than once). The fit is y = a·x + b with μ = +a, σ_μ = s_a, and b ≈ 0 is a check. The graphical method is now μ = (y₂ − y₁)/(x₂ − x₁) on a rising line through the origin.
- No x = 0 spectrum means no A₀, so the material shows a `need_zero` notice and has no fit.
- μ and s_a are unchanged from the old ln(Area/t) fit: ln(A₀/A) = ln A₀ − ln A, and a common time only shifts the intercept. `test_exp6_ratio_and_log_by_hand` checks this.
- The golden/example data now uses t = 100 s and has no "t" key. `examples.json` was regenerated.

## 2026-10-26: Exp 7 frequency column and the defective 4th filter (an earlier team's sheet)

- The professor wants a ν = c/λ (s⁻¹) column right next to wavelength. The Data/Run cards show ν (10¹⁴ s⁻¹, 4 sig. figs) inline after λ (`TableDef.derived[].after`). The engine adds a `sheet` table in the paper layout: # | Filter | λ | ν | Voltage | Ū₀ | σ_Ū₀, one line per reading as typed. Exp 7 frequency units are now s⁻¹ everywhere (plot, ν₀, fit).
- The Brief tells you to draw the table with the ν column before the lab and lists ν for the four lines. There are new notes, E7-table and E7-filter.
- 4 filters means 4 points (the UV filter was dropped from the example data, so the coverage test has df = 2). If the highest-ν point is below the previous one, the engine warns `filter_defective` and says to Exclude that row. Run step "next" and the cheat card say the same.
- The difference check matches wavelengths within 2 nm, so a sheet that says "578" or "436" still works. λ is echoed as typed.
- `test_exp7_team_sheet_nu_column_and_defective_filter` uses the team's photographed readings.

## 2026-11-09: Exp 2, dead time (two-source method), from the guide and the team's final sheet

- New experiment 2 everywhere: engine `exp2.analyze` (`labcalc/experiments/exp2.py`), golden data, examples, `web/src/content/exp2.tsx` and `exp2Guide.tsx` (Run panels and Analysis tab), notes E2-*, ERRATA and PDF_ANALYSIS sections. App order: 5 → 6 → 7 → 2 → 3 → 4.
- Layout follows the final sheet (photos `WhatsApp Image 2026-11-09 …`): No. | T (s) | N_b | n_b (c/s) | N₁b | n₁b | N₂b | n₂b | N₁₂b | n₁₂b | τ ± σ_τ (μs). τ = X/Y (eq. 2.3) and σ_τ = (X/Y)√(σ_X²/X² + σ_Y²/Y²) with σ²_n = N/T², worked for **every** set; the conclusions table lists every set, with the sentence on why they are not averaged. Rates and τ (μs) with 2 decimals, σ_τ with 3 significant figures, plus the GUM-rounded result, e.g. (1.2 ± 0.9)×10² μs.
- X is computed from the counts ((N₁b + N₂b − N₁₂b − N_b)/T), because rounding the rates first changes it (4.04 vs 4.05 on the sheet). The app says so when it happens.
- `test_exp2_team_sheet` checks every number on the sheet: X, Y, τ = 122.22/159.05/293.21 μs, σ_X, σ_Y = 547.6/544.2/544.8, σ_τ = 88.7/88.8/88.9 μs. (The sheet writes 122.21 for set 1; 122.216 rounds to 122.22.)
- Warnings: τ ≤ 0 (Q7), n₁₂b below a single-source rate (lid), a set's background > 3σ from the first background, fewer than 3 sets, σ_τ/τ > 50 %. Exclude on a set keeps it in the sheet and drops it from the results.
- Advanced: the exact solution of eq. 2.2 (Knoll), σ from the full partial derivatives, and all sets pooled.
- Long formulas are split with `\qquad`, so `Tex` stacks them. On a 390 px phone no formula block scrolls sideways on the Brief, Analysis, Results or Questions tabs of Exp 2.

## 2026-11-23: Exp 3 step-by-step Analysis tab (Rydberg), from another team's final sheet

- Source: Team 4's sheet (six photos in `WhatsApp Unknown 2026-11-23 at 5.44.33 PM.zip`, not committed). The Analysis tab (`web/src/content/exp3Guide.tsx`, engine `exp3._sheet` → `extra.guide`) follows its order:
  1. Tables 1 and 2 across the page.
  2. λ → 1/λ² for each line.
  3. Graph 1 (x_Hg vs 1/λ²) with scales, points and the **graphical** B, A from two points.
  4. **LSM** sums S_x, S_y, S_xy, S_xx, then B and A.
  5. λ_H = √(B/(x_H − A)) per line.
  6. λ_H⁻¹ and n_i⁻².
  7. Graph 2 with the **graphical** R_H (optional steepest/shallowest lines give σ).
  8. **LSM** −R_H, S_yy, s_ε², s_RH.
  9. Rounding, the conclusions table, CODATA, and graphical vs LSM.
- Units are the sheet's: x in a.u., 1/λ² in 10¹² m⁻², 1/λ in 10⁶ m⁻¹ (1 µm⁻² = 10¹² m⁻², so the numbers match the Results tab).
- **1:1 rule:** each written number is its formula applied to the *written* numbers before it, in exact decimal arithmetic, then rounded. So every line can be redone on a calculator. Precision:
  - 1/λ², λ_H, λ_H⁻¹ and n⁻²: 4 significant digits.
  - B: 4 significant digits.
  - A: 4 significant digits, but at least 2 decimals.
  - Sums: exact.
  - R_H: 7 digits, because s_ε² is a small difference of large numbers. The bracket is shown term by term.
- Differences from the team's sheet:
  - 1/λ² is rounded where the sheet truncated (6.106 vs 6.105). B = −7.184 and A = 65.76 come out the same, and so do all five λ_H (681.7, 487.2, 432.2, 411.8, 398.4).
  - λ_H⁻¹ has 4 digits (the sheet has 3).
  - The sheet's R_H = 11.61 came from rounding S_xy to 0.502. Keeping the digits gives **R_H = (11.5 ± 0.2)·10⁶ m⁻¹**, which matches the full-precision fit (11.530).
- Run: panels under the Hg/H tables and a new last step "Done" with R_H and a link to the Analysis tab.
- Graphical inputs are stored at `graphical.cal.{x1,y1,x2,y2}` and `graphical.ryd.{…, max_*, min_*}`.
- `test_exp3_team_sheet` and `test_exp3_sheet_partial_and_graphical` check every number.
- On a 390 px phone no formula block scrolls sideways (measured): long sums go 2–3 terms per line, and numerator/denominator get their own lines.

## 2026-12-08: Exp 4 step-by-step Analysis tab (electron diffraction), from Team 4's final sheet

- Source: three photos `WhatsApp Image 2026-12-07 at 10.23.2x PM*.jpeg` (not committed). The Analysis tab (`web/src/content/exp4Guide.tsx`, engine `exp4._sheet` → `extra.guide`) follows the sheet's order:
  1. Table U | U^(−1/2) | D₁ inner/outer/mean | D₂ inner/outer/mean (sheet units kV, kV^(−1/2), cm), with every U^(−1/2) and mean written out.
  2. One graph with both rings (scales for A4 landscape, points, legend). Optional graphical slope per ring → d.
  3. LSM per ring: S_x, S_xx (shared), S_y, S_xy, numerator, denominator, m = (num/den)·10^(−1/2) m·V^½ (the sheet's 10^(−3/2), 10⁻², 10^(−7/2) factors).
  4. S_yy, the bracket term by term, s_ε², s_m.
  5. d = C/m and s_d = C·s_m/m² with C = 3.3·10⁻¹⁰ (eq. 4.8, as on the sheet; scaled by L/13.5 cm if L differs).
  6. Rounding, conclusions table, guide values 2.13/1.23·10⁻¹⁰ m, d₁/d₂.
- Precision: U^(−1/2) 4 significant digits (the sheet wrote 2 decimals), sums exact, m with 7 digits (s_ε² is a small difference), s_ε² 3 digits, s_m² 4, s_m 3, d 4, s_d 3.
- The sheet's ring 1 is reproduced exactly with its own 2-decimal x (S_x = 2.53, S_xx = 1.2907, S_xy₁ = 6.178, m₁ = 1.665, d₁ = 1.982). Ring 2 has a slip: S_xy₂ = 10.7285, written 10.729, which moved m₂ from 2.321 to 2.336 and halved s_m₂. The tab warns about rounding the sums.
- With 4-digit x: d₁ = (1.99 ± 0.06)·10⁻¹⁰ m, d₂ = (1.42 ± 0.07)·10⁻¹⁰ m, the same as the full-precision Results tab.
- Run: a live panel on the measuring step and a new last step "Done" with a link to the Analysis tab. Graphical inputs at `graphical.r1|r2.{x1,y1,x2,y2}`.
- Plot legend: each points series now shows its own colour (the D₁/D₂ plots had both dots orange).
- `test_exp4_team_sheet` and `test_exp4_sheet_partial_and_graphical`. On a 390 px phone no formula block scrolls sideways (measured).

## Next steps

1. **Push**, then check the first CI run, especially the Docker job and the Caddy e2e step (`git push origin main`).
2. **Final walk-through on a real phone** (brief §11). The emulated-phone pass is done: `npm run walkthrough` screenshots every Run step with "How" open and every cheat card, and each was reviewed. What is left is the hands-on version: a real phone, one-handed, ideally in a dim room (Exp 4 dark-room theme).
3. Deploy to the VM: `DEPLOY_HOST=… LAB_DOMAIN=… deploy/deploy.sh setup`, then `deploy/deploy.sh`. On two phones, check that airplane mode and the QR transfer work.
4. Optional polish:
   - Example datasets occasionally show a legitimate 2.5–8σ outlier flag (Exp 3, 4, 6, 7). Decide whether to keep them as demos.
   - Exp 4/Exp 3 `fit_warnings` still use the unweighted studentised residual (D21), which is fragile with only 4 degrees of freedom.

## Gotchas

- In this Windows setup, the Bash tool collapses `\\` to `\` in commands and heredocs. Edit files that contain TeX backslashes with an editor or Write tool, never through shell or Python heredocs.
- Run `python -m labcalc.answers` and `python -m labcalc.golden` with `PYTHONIOENCODING=utf-8` on Windows.
- `web/public/pyodide` and `web/public/py` are generated by `scripts/fetch-py.mjs` and are git-ignored.
- `npm run screens` writes screenshots for visual review. It needs `npm run preview` running.
