import type { ResultadoSemaforo } from "@/lib/consultor/semaforo";

/** Ponto 10 px + rótulo textual (docs/02-design-system.md: Saudável / Atenção / Crítico). */
export function Semaforo({ value }: { value: ResultadoSemaforo }) {
  return (
    <span className="sem" title={value.motivos.join(" · ") || "Indicadores dentro das metas"}>
      <i className={value.cor} aria-hidden="true" />
      {value.rotulo}
    </span>
  );
}
