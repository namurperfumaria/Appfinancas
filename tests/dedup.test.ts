import { describe, expect, it } from "vitest";
import { assignDedupKeys, baseDedupKey, deduplicate } from "@/lib/categorization";
import { csvParser, ofxParser } from "@/lib/parsers";
import { fixture } from "./helpers";

const p = (date: string, description: string, amount: number, fitId?: string) => ({
  date,
  description,
  amount,
  accountId: "acc",
  ...(fitId ? { fitId } : {}),
});

describe("deduplicação", () => {
  it("usa fitId quando existe", () => {
    expect(baseDedupKey(p("2026-11-01", "X", -1, "F1"))).toBe("acc|fit|F1");
    const r = deduplicate(["acc|fit|F1"], [p("2026-11-01", "outra descrição", -1, "F1"), p("2026-11-01", "X", -1, "F2")]);
    expect(r.novas.map((t) => t.fitId)).toEqual(["F2"]);
    expect(r.duplicadas).toHaveLength(1);
  });

  it("sem fitId usa data + valor + descrição normalizada (acentos/caixa/horário não importam)", () => {
    const a = baseDedupKey(p("2026-11-01", "Padaria São João 14:22", -12.5));
    const b = baseDedupKey(p("2026-11-01", "PADARIA SAO JOAO", -12.5));
    expect(a).toBe(b);
    expect(baseDedupKey(p("2026-11-02", "PADARIA SAO JOAO", -12.5))).not.toBe(a);
    expect(baseDedupKey(p("2026-11-01", "PADARIA SAO JOAO", -12.4))).not.toBe(a);
  });

  it("preserva lançamentos idênticos legítimos no mesmo extrato", () => {
    const keys = assignDedupKeys([p("2026-11-01", "CAFE", -5), p("2026-11-01", "CAFE", -5)]).map((t) => t.dedupKey);
    expect(new Set(keys).size).toBe(2);
    const r = deduplicate([], [p("2026-11-01", "CAFE", -5), p("2026-11-01", "CAFE", -5)]);
    expect(r.novas).toHaveLength(2);
  });

  it("reimportar o mesmo arquivo não duplica (OFX e CSV)", () => {
    for (const [parser, file] of [
      [ofxParser, "itau-sgml.ofx"],
      [csvParser, "bradesco.csv"],
    ] as const) {
      const txs = parser.parse(fixture(file), { accountId: "acc" }).transactions;
      const first = deduplicate([], txs);
      const second = deduplicate(first.novas.map((t) => t.dedupKey), txs);
      expect(second.novas).toHaveLength(0);
      expect(second.duplicadas).toHaveLength(txs.length);
    }
  });

  it("extratos sobrepostos importam só o que é novo", () => {
    const jan = [p("2026-11-01", "A", -1), p("2026-11-02", "B", -2)];
    const overlap = [p("2026-11-02", "B", -2), p("2026-11-03", "C", -3)];
    const first = deduplicate([], jan);
    const r = deduplicate(first.novas.map((t) => t.dedupKey), overlap);
    expect(r.novas.map((t) => t.description)).toEqual(["C"]);
  });

  it("mesma transação em contas diferentes não é duplicada", () => {
    const r = deduplicate([baseDedupKey(p("2026-11-01", "A", -1))], [{ ...p("2026-11-01", "A", -1), accountId: "outra" }]);
    expect(r.novas).toHaveLength(1);
  });
});
