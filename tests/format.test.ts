import { describe, expect, it } from "vitest";
import {
  formatBRL,
  formatBRLCompact,
  formatCompactNumber,
  formatDate,
  formatDateShort,
  formatDayHeader,
  formatDelta,
  formatMonth,
  formatMonthShort,
  formatPercent,
  formatSignedBRL,
} from "@/lib/format/brl";

// Conforme docs/02-design-system.md §6 (menos tipográfico U+2212).
const M = "\u2212";

describe("formatação BRL", () => {
  it("completo pt-BR", () => {
    expect(formatBRL(1234.56)).toBe("R$ 1.234,56");
    expect(formatBRL(-1234.5)).toBe(`${M}R$ 1.234,50`);
    expect(formatBRL(0)).toBe("R$ 0,00");
    expect(formatBRL(-0)).toBe("R$ 0,00");
    expect(formatBRL(-0.001)).toBe("R$ 0,00");
    expect(formatSignedBRL(10)).toBe("+R$ 10,00");
    expect(formatSignedBRL(9800)).toBe("+R$ 9.800,00");
    expect(formatSignedBRL(-10)).toBe(`${M}R$ 10,00`);
  });
  it("compacto", () => {
    expect(formatBRLCompact(980)).toBe("R$ 980");
    expect(formatBRLCompact(950.4)).toBe("R$ 950");
    expect(formatBRLCompact(1234)).toBe("R$ 1,2 mil");
    expect(formatBRLCompact(12000)).toBe("R$ 12,0 mil");
    expect(formatBRLCompact(1250)).toBe("R$ 1,3 mil"); // half-up
    expect(formatBRLCompact(999.6)).toBe("R$ 1,0 mil");
    expect(formatBRLCompact(999_960)).toBe("R$ 1,0 mi");
    expect(formatBRLCompact(3_400_000)).toBe("R$ 3,4 mi");
    expect(formatBRLCompact(-1500)).toBe(`${M}R$ 1,5 mil`);
    expect(formatBRLCompact(1_200_000_000)).toBe("R$ 1,2 bi");
    expect(formatCompactNumber(1234)).toBe("1,2 mil");
  });
  it("percentual, delta, mês e data", () => {
    expect(formatPercent(0.153)).toBe("15,3%");
    expect(formatPercent(0.2)).toBe("20,0%");
    expect(formatPercent(-0.042)).toBe(`${M}4,2%`);
    expect(formatPercent(null)).toBe("—");
    expect(formatDelta(0.12)).toBe("▲ 12,0%");
    expect(formatDelta(-0.034)).toBe("▼ 3,4%");
    expect(formatMonth("2026-11")).toBe("novembro de 2026");
    expect(formatMonthShort("2026-03")).toBe("mar/26");
    expect(formatDate("2026-11-05")).toBe("05/11/2026");
    expect(formatDateShort("2026-12-16")).toBe("16 dez");
    expect(formatDayHeader("2026-12-16")).toBe("Quarta, 16 de dezembro");
  });
});
