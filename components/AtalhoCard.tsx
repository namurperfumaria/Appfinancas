"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icons";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

/** Link do iCloud do atalho "Lançar Gasto" para clientes (sem chave dentro; ele lê a chave copiada). */
export const ATALHO_ICLOUD = process.env.NEXT_PUBLIC_ATALHO_ICLOUD ?? "";

interface Estado {
  criado_em: string;
  usado_em: string | null;
  chave_hash: string;
}

const dataHora = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(iso));

/** Card "Atalho do iPhone e Siri" em Configurações (modo nuvem). */
export function AtalhoCard({ userId }: { userId: string }) {
  const db = getSupabaseBrowserClient();
  const [estado, setEstado] = useState<Estado | null | undefined>(undefined);
  const [chave, setChave] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [origem, setOrigem] = useState("https://nocentavo.vercel.app");

  useEffect(() => setOrigem(window.location.origin), []);

  const carregar = useCallback(async () => {
    if (!db) return;
    const { data } = await db.from("atalho_chave").select("criado_em,usado_em,chave_hash").eq("usuario_id", userId).maybeSingle();
    const e = data as Estado | null;
    setEstado(e && !e.chave_hash.startsWith("revogada-") ? e : null);
  }, [db, userId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const gerar = async () => {
    if (!db) return;
    if (estado && !confirm("Gerar uma chave nova? A chave antiga para de funcionar e você precisa trocar no atalho.")) return;
    setBusy(true);
    setErro(null);
    const { data, error } = await db.rpc("atalho_gerar_chave");
    setBusy(false);
    if (error) return setErro("Não foi possível gerar a chave agora. Tente de novo.");
    const nova = String(data);
    setChave(nova);
    // já copia: o atalho dos clientes lê a chave da área de transferência na primeira vez
    try {
      await navigator.clipboard.writeText(nova);
      setCopiado("chave");
    } catch {
      /* o botão Copiar continua disponível */
    }
    await carregar();
  };

  const revogar = async () => {
    if (!db || !confirm("Desligar o atalho? Ele para de lançar até você gerar uma chave nova.")) return;
    setBusy(true);
    await db.rpc("atalho_revogar_chave");
    setBusy(false);
    setChave(null);
    await carregar();
  };

  const copiar = async (valor: string, nome: string) => {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(nome);
      setTimeout(() => setCopiado(null), 2500);
    } catch {
      setErro("Não consegui copiar. Toque e segure no texto para copiar.");
    }
  };

  const url = `${origem}/api/atalho`;

  return (
    <section className="card stack mt" id="atalho" aria-labelledby="atalho-h">
      <h2 id="atalho-h">Atalho do iPhone e Siri</h2>
      <p className="muted">
        Lance sem abrir o app: diga <strong>“E aí Siri, lançar gasto”</strong> e fale <strong>mercado 45 e 90</strong>, ou toque no atalho na tela de
        início e digite. O gasto entra aqui na hora, já com categoria.
      </p>

      {ATALHO_ICLOUD && (
        <ol className="atalho-rapido">
          <li>
            <strong>Ative:</strong> toque em <em>{estado ? "Gerar chave nova" : "Gerar minha chave"}</em>. A chave já fica copiada.
          </li>
          <li>
            <strong>Instale:</strong>{" "}
            <a href={ATALHO_ICLOUD} target="_blank" rel="noreferrer">toque aqui e depois em “Adicionar Atalho”</a>.
          </li>
          <li>
            <strong>Ligue:</strong> rode o atalho uma vez (toque nele no app Atalhos) e permita colar. Pronto, ele guarda sua chave.
          </li>
        </ol>
      )}

      {estado === undefined ? (
        <p className="sub">Carregando…</p>
      ) : chave ? (
        <div className="stack">
          <div className="alert in">
            <Icon name="lock" />
            <div>
              <strong>Sua chave (aparece só agora)</strong>
              <p>Ela funciona como uma senha do atalho. Não mande para ninguém.</p>
            </div>
          </div>
          <div className="wa-codigo atalho-chave">{chave}</div>
          <div className="row-wrap">
            <button type="button" className="btn" onClick={() => copiar(chave, "chave")}><Icon name="check" />{copiado === "chave" ? "Chave copiada" : "Copiar chave"}</button>
          </div>
        </div>
      ) : estado ? (
        <div className="alert ok">
          <Icon name="check" />
          <div>
            <strong>Atalho ativo</strong>
            <p>Chave criada em {dataHora(estado.criado_em)}{estado.usado_em ? `, último uso em ${dataHora(estado.usado_em)}` : ", ainda não usada"}.</p>
          </div>
        </div>
      ) : null}

      <div className="row-wrap">
        {!chave && <button type="button" className={estado ? "btn btn-s" : "btn"} onClick={gerar} disabled={busy}><Icon name="spark" />{estado ? "Gerar chave nova" : "Gerar minha chave"}</button>}
        {estado && <button type="button" className="btn btn-s btn-danger" onClick={revogar} disabled={busy}>Desligar</button>}
      </div>

      <details className="atalho-passos" open={Boolean(chave) && !ATALHO_ICLOUD}>
        <summary>{ATALHO_ICLOUD ? "Prefere montar o atalho você mesmo?" : "Passo a passo para montar o atalho (uns 5 minutos)"}</summary>
        <p className="sub">Faça uma vez só. Tenha a chave copiada (botão acima) antes de começar.</p>

        <h3 className="atalho-etapa">1. Criar o atalho</h3>
        <ol>
          <li>Abra o app <strong>Atalhos</strong> (ícone colorido que já vem no iPhone) e toque no <strong>+</strong>, no canto de cima.</li>
          <li>Toque no nome lá no topo &gt; <strong>Renomear</strong> e escreva <strong>Lançar Gasto</strong>. É esse nome que você fala para a Siri.</li>
        </ol>

        <h3 className="atalho-etapa">2. Ação “Pedir Texto”</h3>
        <ol>
          <li>Toque em <strong>Buscar Ações</strong>, procure <strong>Pedir Entrada</strong> e toque nela. No atalho ela aparece como <strong>“Pedir Texto com Texto”</strong>.</li>
          <li>
            Toque no segundo <strong>Texto</strong> (o que vem depois de “com”) e escreva <em>O que você gastou?</em>
          </li>
          <li>
            Toque na setinha da ação: deixe <strong>Resposta Padrão vazia</strong> e <strong>desligue</strong> Permitir Múltiplas Linhas.
          </li>
        </ol>

        <h3 className="atalho-etapa">3. Ação “Obter Conteúdo do URL”</h3>
        <ol>
          <li>Busque e adicione <strong>Obter Conteúdo do URL</strong>, logo abaixo do Pedir Texto.</li>
          <li>
            Toque no campo do endereço e <strong>digite</strong> (não cole, porque colado o atalho pode dar erro de “Texto com Formatação”):
            <div className="atalho-url">
              <code>{url}</code>
            </div>
          </li>
          <li>Toque na setinha da ação. Em <strong>Método</strong> escolha <strong>POST</strong>. Em <strong>Pedir Corpo</strong> escolha <strong>JSON</strong>.</li>
          <li>
            Toque em <strong>Adicionar novo campo &gt; Texto</strong>. Onde aparece “Chave” em cinza, escreva <code>chave</code>. Onde aparece “Texto” em
            cinza, <strong>cole a sua chave</strong> (começa com nc_).
          </li>
          <li>
            Toque de novo em <strong>Adicionar novo campo &gt; Texto</strong>. No nome escreva <code>texto</code>. No valor <strong>não digite nada</strong>:
            toque nele, depois em <strong>Variável</strong> (na barrinha acima do teclado) &gt; <strong>Selecionar Variável</strong> e toque no bloco{" "}
            <strong>Pedir Texto</strong> lá em cima. Tem que entrar uma etiqueta <strong>azul</strong> “Texto Fornecido”.
          </li>
        </ol>
        <div className="alert in">
          <Icon name="alert" />
          <div>
            <strong>Confira antes de seguir</strong>
            <p>
              Os nomes dos campos são <code>chave</code> e <code>texto</code>, tudo minúsculo. O “Texto” e o “Chave” em cinza são só espaços vazios. O valor
              do campo <code>texto</code> tem que ser a etiqueta azul, não as palavras digitadas.
            </p>
          </div>
        </div>

        <h3 className="atalho-etapa">4. Ação “Mostrar Resultado”</h3>
        <ol>
          <li>Busque e adicione <strong>Mostrar Resultado</strong> no final. Ela já vem com “Conteúdo do URL”. É ela que mostra a resposta (e a Siri lê em voz alta).</li>
        </ol>

        <h3 className="atalho-etapa">5. Testar</h3>
        <ol>
          <li>Toque no <strong>▶</strong> lá embaixo, digite <em>uber 23 ontem</em> e confirme.</li>
          <li>Deve aparecer: <em>Gasto: Uber · R$ 23,00 · Transporte… · ontem</em>. Rode de novo e digite <em>desfazer</em> para apagar o teste.</li>
          <li>Pela voz: <strong>“E aí Siri, Lançar Gasto”</strong>. Para ter um ícone: segure o atalho &gt; Compartilhar &gt; <strong>Adicionar à Tela de Início</strong>.</li>
        </ol>

        <h3 className="atalho-etapa">Se aparecer…</h3>
        <ul className="atalho-erros">
          <li><strong>“Não consegui converter de Texto com Formatação para URL”</strong>: o endereço foi colado. Apague e digite à mão.</li>
          <li><strong>A mensagem de ajuda (“Diga ou digite o gasto…”)</strong>: o campo <code>texto</code> está sem nome ou vazio.</li>
          <li><strong>“Não achei o valor em ‘Texto Fornecido’”</strong>: as palavras foram digitadas. Troque pela etiqueta azul (passo 3).</li>
          <li><strong>“Atalho ainda sem chave” ou “Chave trocada”</strong>: gere uma chave nova aqui e cole no campo <code>chave</code>.</li>
          <li><strong>A caixa já abre com “O que você gastou?” escrito dentro</strong>: a pergunta foi para Resposta Padrão. Apague de lá (passo 2).</li>
        </ul>
        <p className="sub">Comandos: diga <strong>resumo</strong> para ver o mês ou <strong>desfazer</strong> para apagar o último lançamento.</p>
      </details>
      {erro && <p className="neg small" role="alert">{erro}</p>}
    </section>
  );
}
