"use client";

import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { Icon } from "@/components/Icons";
import { ATALHO_URL, dataHoraBR, useAtalho } from "@/components/useAtalho";

/** Vídeo de explicação (Instagram/Reels). Definido na Vercel quando o Thierry publicar. */
const VIDEO = process.env.NEXT_PUBLIC_ATALHO_VIDEO ?? "";

function Passo({ n, titulo, feito, children }: { n: number; titulo: string; feito?: boolean; children: React.ReactNode }) {
  return (
    <section className={`card passo${feito ? " passo-feito" : ""}`} aria-labelledby={`passo-${n}`}>
      <div className="passo-topo">
        <span className="passo-num" aria-hidden="true">{feito ? <Icon name="check" /> : n}</span>
        <h2 id={`passo-${n}`}>{titulo}</h2>
      </div>
      <div className="passo-corpo">{children}</div>
    </section>
  );
}

const N = ({ n }: { n: number }) => <span className="marca-num" aria-label={`marcação ${n}`}>{n}</span>;

export default function AtalhoPage() {
  const { mode, user } = useAuth();
  const a = useAtalho(mode === "nuvem" ? user?.id : undefined);

  return (
    <div className="narrow atalho-pagina">
      <section className="atalho-hero">
        <div className="atalho-hero-icone"><Icon name="mic" /></div>
        <div className="eyebrow">Novo</div>
        <h1>Lance gastos e receitas falando</h1>
        <p>
          “E aí Siri, <strong>Lançar Gasto</strong>” e fale. Entra na hora, sem abrir o app.
        </p>
        <div className="atalho-exemplos" aria-label="Exemplos do que falar">
          <span>“mercado 45 e 90”</span>
          <span>“uber 23 ontem”</span>
          <span>“tênis 300 no crédito em 3x”</span>
          <span>“recebi 3500 salário”</span>
        </div>
        <p className="atalho-hero-sub">Configure uma vez só, em uns 5 minutos. Siga os passos abaixo, na ordem.</p>
        {VIDEO && (
          <a className="btn atalho-video" href={VIDEO} target="_blank" rel="noreferrer">▶ Ver o vídeo explicando</a>
        )}
      </section>

      {mode !== "nuvem" && (
        <div className="alert at mt">
          <Icon name="alert" />
          <div><strong>Disponível com conta</strong><p>Entre com sua conta para gerar a chave do atalho.</p></div>
        </div>
      )}

      <Passo n={1} titulo="Gere a sua chave" feito={Boolean(a.estado)}>
        <p>A chave liga o atalho à <strong>sua</strong> conta. Ela é como uma senha: não mande para ninguém.</p>
        {a.chave ? (
          <div className="stack">
            <div className="wa-codigo atalho-chave">{a.chave}</div>
            <button type="button" className="btn btn-p" onClick={() => a.copiar(a.chave!, "chave")}>
              <Icon name="check" />{a.copiado === "chave" ? "Chave copiada!" : "Copiar chave"}
            </button>
            <p className="sub">Ela já foi copiada. Você vai colar no passo 4.</p>
          </div>
        ) : a.estado ? (
          <div className="stack">
            <div className="alert ok">
              <Icon name="check" />
              <div>
                <strong>Você já tem uma chave</strong>
                <p>Criada em {dataHoraBR(a.estado.criado_em)}{a.estado.usado_em ? `, usada pela última vez em ${dataHoraBR(a.estado.usado_em)}` : ", ainda não usada"}.</p>
              </div>
            </div>
            <p className="sub">Por segurança ela só aparece quando é criada. Se não tem mais a chave, gere uma nova (a antiga para de funcionar).</p>
            <button type="button" className="btn btn-s" onClick={a.gerar} disabled={a.busy}><Icon name="spark" />Gerar chave nova e copiar</button>
          </div>
        ) : (
          <button type="button" className="btn btn-p btn-grande" onClick={a.gerar} disabled={a.busy || mode !== "nuvem"}>
            <Icon name="spark" />{a.busy ? "Gerando…" : "Gerar e copiar minha chave"}
          </button>
        )}
        {a.erro && <p className="neg small" role="alert">{a.erro}</p>}
      </Passo>

      <Passo n={2} titulo="Crie o atalho">
        <a className="btn btn-p btn-grande" href="shortcuts://create-shortcut"><Icon name="plus" />Abrir o app Atalhos</a>
        <ol className="passo-lista">
          <li>O botão acima abre um atalho novo. Se não abrir, entre no app <strong>Atalhos</strong> (já vem no iPhone) e toque no <strong>+</strong>.</li>
          <li>Toque no nome lá no topo &gt; <strong>Renomear</strong> e escreva <strong>Lançar Gasto</strong>. É o nome que você fala para a Siri.</li>
        </ol>
      </Passo>

      <Passo n={3} titulo="Adicione a pergunta">
        <p>Toque em <strong>Buscar Ações</strong>, procure <strong>Pedir Entrada</strong> e toque nela. Ela aparece como <strong>“Pedir Texto com Texto”</strong>.</p>
        <img className="passo-img" src="/atalho/b1_pedir.jpg" alt="Ação Pedir Texto com as marcações 1, 2 e 3" loading="lazy" />
        <ol className="passo-marcas">
          <li><N n={1} />Toque no <strong>segundo “Texto”</strong> (depois de “com”) e escreva <strong>O que você gastou?</strong></li>
          <li><N n={2} />Abra a setinha da ação: <strong>Resposta Padrão fica vazia</strong>.</li>
          <li><N n={3} /><strong>Desligue</strong> Permitir Múltiplas Linhas.</li>
        </ol>
      </Passo>

      <Passo n={4} titulo="Ligue o atalho ao No Centavo">
        <p>Busque e adicione <strong>Obter Conteúdo do URL</strong>, logo abaixo da pergunta.</p>
        <img className="passo-img" src="/atalho/b2_url.jpg" alt="Ação Obter Conteúdo do URL com as marcações 1 a 5" loading="lazy" />
        <ol className="passo-marcas">
          <li>
            <N n={1} />Toque no endereço e <strong>digite à mão</strong> (colado dá erro):
            <code className="passo-codigo">{ATALHO_URL}</code>
          </li>
          <li><N n={2} />Abra a setinha. <strong>Método: POST</strong>.</li>
          <li><N n={3} /><strong>Pedir Corpo: JSON</strong>.</li>
          <li><N n={4} /><strong>Adicionar novo campo &gt; Texto</strong>. Nome: <code>chave</code>. Valor: <strong>cole a sua chave</strong>.</li>
          <li><N n={5} />De novo <strong>Adicionar novo campo &gt; Texto</strong>. Nome: <code>texto</code>. O valor é o próximo passo.</li>
        </ol>
        <div className="alert in"><Icon name="alert" /><div><p>Nomes em minúsculas: <code>chave</code> e <code>texto</code>. O “Chave” e o “Texto” em cinza são só espaços vazios.</p></div></div>
      </Passo>

      <Passo n={5} titulo="Use a etiqueta azul no campo “texto”">
        <p>O valor do campo <code>texto</code> <strong>não é digitado</strong>: é uma etiqueta azul com o que você falar.</p>
        <img className="passo-img" src="/atalho/c_variavel.jpg" alt="Barra acima do teclado com o botão Variável marcado" loading="lazy" />
        <ol className="passo-marcas">
          <li><N n={1} />Toque no valor do campo <code>texto</code>. Na barrinha acima do teclado, toque em <strong>Variável</strong> &gt; <strong>Selecionar Variável</strong>. Não toque no link ao lado.</li>
        </ol>
        <img className="passo-img" src="/atalho/d_selecionar.jpg" alt="Tela Selecionar Variável com o bloco Pedir Texto marcado" loading="lazy" />
        <ol className="passo-marcas" start={2}>
          <li><N n={2} />Toque no bloco <strong>Pedir Texto</strong> lá em cima. Tem que aparecer a etiqueta azul <strong>“Texto Fornecido”</strong>.</li>
        </ol>
      </Passo>

      <Passo n={6} titulo="Mostre a resposta e teste">
        <ol className="passo-lista">
          <li>Busque e adicione <strong>Mostrar Resultado</strong> no final. É ele que mostra a confirmação (e a Siri lê em voz alta).</li>
          <li>Toque no <strong>▶</strong> lá embaixo:</li>
        </ol>
        <img className="passo-img" src="/atalho/b3_play.jpg" alt="Botão de testar o atalho marcado" loading="lazy" />
        <ol className="passo-lista" start={3}>
          <li>Digite <strong>uber 23 ontem</strong> e confirme. Deve aparecer algo assim:</li>
        </ol>
        <img className="passo-img passo-img-p" src="/atalho/f_sucesso.jpg" alt="Exemplo de resposta: Gasto Uber, R$ 23,00, Transporte, ontem" loading="lazy" />
        <p className="sub">Para apagar o teste, rode de novo e diga <strong>desfazer</strong>. <Link href="/transacoes">Ver meus lançamentos</Link></p>
      </Passo>

      <Passo n={7} titulo="Pronto! Agora é só falar">
        <ul className="passo-lista">
          <li><strong>Pela Siri:</strong> “E aí Siri, Lançar Gasto” → “farmácia 37 reais”.</li>
          <li><strong>Ícone na tela de início:</strong> no app Atalhos, segure o atalho &gt; Compartilhar &gt; <strong>Adicionar à Tela de Início</strong>.</li>
          <li><strong>Comandos:</strong> “resumo” mostra o mês; “desfazer” apaga o último lançamento.</li>
          <li><strong>Receitas (entradas):</strong> use o mesmo atalho e comece com “recebi”, “receita” ou “+”: “recebi 3500 salário”, “receita 800 consultoria”, “+200 freela”.</li>
          <li><strong>Cartão de crédito:</strong> fale “no crédito” ou o nome do cartão: “mercado 120 no nubank”. Vai para a fatura certa.</li>
          <li><strong>Parcelado e fixo:</strong> “tênis 300 em 3x”, “academia 99 fixo”.</li>
        </ul>
      </Passo>

      <details className="card mt atalho-erros-card">
        <summary><strong>Deu erro? Veja o que fazer</strong></summary>
        <ul className="atalho-erros">
          <li><strong>“Não conseguiu converter de Texto com Formatação para URL”</strong>: o endereço foi colado. Apague e digite à mão (passo 4).</li>
          <li><strong>Aparece a lista de exemplos</strong>: o campo <code>texto</code> está sem nome ou vazio (passos 4 e 5).</li>
          <li><strong>“Não achei o valor em ‘Texto Fornecido’”</strong>: as palavras foram digitadas. Use a etiqueta azul (passo 5).</li>
          <li><strong>“Atalho ainda sem chave” ou “Chave trocada”</strong>: gere uma chave nova (passo 1) e cole no campo <code>chave</code>.</li>
          <li><strong>A caixinha já abre com a pergunta escrita</strong>: ela foi para Resposta Padrão. Apague de lá (passo 3).</li>
        </ul>
        <p className="sub"><a href="/atalho/manual-atalho-iphone.pdf" target="_blank" rel="noreferrer">Baixar o manual em PDF</a></p>
      </details>

      {a.estado && (
        <p className="sub mt">
          Quer desligar o atalho? <button type="button" className="link-btn" onClick={a.revogar} disabled={a.busy}>Desligar minha chave</button>
        </p>
      )}
    </div>
  );
}
