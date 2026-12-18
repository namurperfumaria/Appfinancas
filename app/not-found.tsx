import Link from "next/link";

export default function NotFound() {
  return (
    <div className="narrow" style={{ textAlign: "center", padding: "48px 16px" }}>
      <div className="eyebrow">Erro 404</div>
      <h1>Página não encontrada</h1>
      <p>O endereço pode estar errado ou a página mudou de lugar.</p>
      <p style={{ marginTop: 24 }}>
        <Link className="btn" href="/">Voltar ao Painel</Link>
      </p>
    </div>
  );
}
