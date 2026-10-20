import { describe, expect, it } from "vitest";
import type { Plot } from "../lib/engineTypes";
import { fmtNum, hoverAt, layout, lineYAt } from "./Plot";

const plot: Plot = {
  id: "t", title: "t", x: { label: "x", unit: "cm" }, y: { label: "ln(A₀/A)", unit: "" },
  series: [
    { name: "Al", kind: "points", x: [0, 1, 2], y: [0, 0.2, 0.41], ids: ["a", "b", "c"], labels: ["Al x = 0 cm", "Al x = 1 cm", "Al x = 2 cm"] },
    { name: "Al fit", kind: "line", x: [0, 2], y: [-0.005, 0.405] },
  ],
};

describe("plot hover", () => {
  it("reads a straight line exactly between its ends and nothing outside them", () => {
    expect(lineYAt({ x: [0, 2], y: [1, 5] }, 0.5)).toBe(2);
    expect(lineYAt({ x: [2, 0], y: [5, 1] }, 1.5)).toBe(4);
    expect(lineYAt({ x: [0, 2], y: [1, 5] }, 2.5)).toBeNull();
  });

  it("formats with up to 6 significant digits and a typographic minus", () => {
    expect(fmtNum(0.2049999)).toBe("0.205");
    expect(fmtNum(-1.234567)).toBe("−1.23457");
    expect(fmtNum(6.62607015e-34)).toBe("6.62607×10⁻³⁴");
    expect(fmtNum(0)).toBe("0");
  });

  it("snaps to a data point near the pointer, else reads every line at the pointer's x", () => {
    const L = layout(plot, 400, false);
    const pt = hoverAt(plot, L, L.X(1) + 3, L.Y(0.2) - 3);
    expect(pt).toMatchObject({ kind: "point", x: 1, y: 0.2, name: "Al x = 1 cm" });
    const ln = hoverAt(plot, L, L.X(1.5), L.m.t + 2);
    expect(ln?.kind).toBe("line");
    if (ln?.kind === "line") {
      expect(ln.x).toBeCloseTo(1.5, 9);
      expect(ln.rows[0].y).toBeCloseTo(-0.005 + 0.205 * 1.5, 9);
    }
    expect(hoverAt(plot, L, 2, 2)).toBeNull(); // outside the plot area
  });
});
