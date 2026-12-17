/* eslint-disable @next/next/no-img-element */
/** Logo horizontal "Mira" (conceito 1), com versão para tema escuro trocada por CSS. */
export function BrandLogo({ className = "" }: { className?: string }) {
  return (
    <>
      <img src="/brand/logo-horizontal.svg" alt="No Centavo, por Thierry Finanças" width={429} height={128} className={`logo logo-light ${className}`} />
      <img src="/brand/logo-horizontal-escuro.svg" alt="No Centavo, por Thierry Finanças" width={429} height={128} className={`logo logo-dark ${className}`} />
    </>
  );
}

/**
 * Selo "Mês fechado": check dourado do conceito 2 (docs/marca/conceito2-simbolo.svg),
 * usado quando não há lançamentos "A classificar" no mês.
 */
export function MonthClosedSeal({ title = "Todos os lançamentos do mês estão classificados" }: { title?: string }) {
  return (
    <span className="seal" title={title} role="status">
      <svg viewBox="22 18 64 56" aria-hidden="true" focusable="false">
        <path d="M32.5 50.5 L45 63 L76.05 28.15" fill="none" stroke="currentColor" strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Mês fechado
    </span>
  );
}
