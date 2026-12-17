import Link from "next/link";

/** Faixa obrigatória das páginas legais enquanto não houver revisão jurídica. */
export function DraftBanner() {
  return (
    <div className="alert at draft-banner" role="note" style={{ marginBottom: 20 }}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3l10 18H2z" />
        <path d="M12 10v4M12 17h.01" />
      </svg>
      <div>
        <strong>Rascunho — revisar com advogado antes de publicar</strong>
        <p>
          Texto preliminar, sem validade jurídica. Campos destacados como <span className="fill">[a preencher]</span> dependem de
          dados da empresa e de decisão do responsável.
        </p>
      </div>
    </div>
  );
}

/** Campo a preencher. */
export function Fill({ children }: { children: React.ReactNode }) {
  return <span className="fill">[{children}]</span>;
}

export function LegalNav({ current }: { current: "termos" | "privacidade" }) {
  return (
    <p className="sub" style={{ marginTop: 32 }}>
      {current === "termos" ? <Link href="/privacidade">Ler a Política de Privacidade</Link> : <Link href="/termos">Ler os Termos de Uso</Link>}
      {" · "}
      <Link href="/">Voltar ao painel</Link>
    </p>
  );
}
