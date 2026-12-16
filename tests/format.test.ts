import { describe, expect, it } from "vitest";
import { formatBRL, formatBRLCompact, formatDate, formatMonth, formatMonthShort, formatPercent, formatSignedBRL } from "@/lib/format/brl";

describe("formatação BRL", () => {
  it("padrão pt-BR", () => {
    expect(formatBRL(1234.56)).toBe("R$ 1.234,56");
    expect(formatBRL(-1234.5)).toBe("-R$ 1.234,50");
    expect(formatBRL(0)).toBe("R$ 0,00");
    expect(formatBRL(-0)).toBe("R$ 0,00");
    expect(formatSignedBRL(10)).toBe("+R$ 10,00");
  });
  it("compacto", () => {
    expect(formatBRLCompact(950)).toBe("R$ 950,00");
    expect(formatBRLCompact(1234)).toBe("R$ 1,2 mil");
    expect(formatBRLCompact(12000)).toBe("R$ 12 mil");
    expect(formatBRLCompact(3_400_000)).toBe("R$ 3,4 mi");
    expect(formatBRLCompact(-1500)).toBe("-R$ 1,5 mil");
    expect(formatBRLCompact(999_999)).toBe("R$ 999,9 mil");
    expect(formatBRLCompact(1_100_000_000)).toBe("R$ 1,1 bi");
  });
  it("percentual, mês e data", () => {
    expect(formatPercent(0.153)).toBe("15,3%");
    expect(formatPercent(null)).toBe("—");
    expect(formatMonth("2026-11")).toBe("novembro de 2026");
    expect(formatMonthShort("2026-03")).toBe("mar/26");
    expect(formatDate("2026-11-05")).toBe("05/11/2026");
  });
});
