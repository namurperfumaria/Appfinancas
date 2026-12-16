# 02 — Design System (v0.1, identidade neutra provisória)

> Mobile-first (360 px) → desktop (≥ 1024 px). pt-BR, BRL, America/Sao_Paulo. Protótipo: `docs/prototipo/index.html`.
> Marca provisória: sóbria e premium (tinta azul-marinho + acento ouro discreto). Trocar só os tokens `--cor-primaria*` e `--cor-acento*` quando o Thierry definir @, logo e cores.

## 1. Princípios
1. **Número primeiro**: cada tela responde uma pergunta ("quanto sobra?", "o que vence?"). O valor é o elemento mais forte; rótulo vem acima, pequeno.
2. **Calma, não alarme**: vermelho só para saldo negativo, estouro de orçamento e atraso. Resto em neutros.
3. **Padronização numérica**: o mesmo número aparece igual em todo lugar (formato, alinhamento, casas).
4. **Cor = significado**: categorias usam as cores do `categorias.json`; semânticas (positivo/negativo/atenção) nunca são reaproveitadas para decoração.
5. **Uma ação principal por tela** (botão primário único); o resto é secundário/fantasma.
6. **Educa sem recomendar ativo**: insights falam de comportamento e prioridade (reserva → dívidas → metas), nunca de produto.

## 2. Paleta (AA verificado)
| Token | Claro | Escuro | Contraste |
|---|---|---|---|
| fundo | `#F6F7F9` | `#0B1020` | — |
| superfície / superfície-2 | `#FFFFFF` / `#F1F3F6` | `#121A2B` / `#1A2438` | — |
| borda | `#E2E6EC` | `#26324A` | decorativa |
| texto | `#0F172A` | `#E6E9EF` | 17,9 / 14,3 |
| texto-2 | `#475569` | `#A3AEC2` | 7,6 / 7,8 |
| texto-3 (legendas) | `#5A6678` | `#8391A8` | 5,4 / 5,5 |
| primária (marca) | `#1D3A6E` (texto branco 11,2) | `#8DB4F2` (texto `#0B1020` 9,0) | |
| acento (metas/premium) | `#8A6420` | `#D9B26A` | 5,4 / 8,7 |
| positivo | `#15803D` | `#4ADE80` | 5,0 / 10,0 |
| negativo | `#B91C1C` | `#F87171` | 6,5 / 6,3 |
| atenção | `#B45309` | `#FBBF24` | 5,0 / 10,4 |

Fundos suaves: `#DCFCE7`, `#FEE2E2`, `#FEF3C7` (texto semântico por cima ≥ 4,5); no escuro, a cor a 14%.
**Categorias**: cor do JSON como ponto/barra/fatia (objeto gráfico, alvo 3:1); o texto do chip é sempre `--cor-texto`. No escuro, aplicar `color-mix(in srgb, cor 70%, white)` para cores escuras (Dívidas, Pets, Seguros, Impostos). Nunca depender só de cor: chip sempre tem nome, gráfico sempre tem legenda com valor.

## 3. Tipografia
- **Inter** se instalada; senão pilha do sistema: `Inter, -apple-system, "Segoe UI", Roboto, system-ui, sans-serif`. Sem fonte remota no MVP (LGPD + performance).
- Números: `font-variant-numeric: tabular-nums;` em todo valor, data e percentual.
- Escala (px/linha): display 32/38 600 · h1 24/30 600 · h2 18/24 600 · corpo 15/22 400 · rótulo 13/18 500 · legenda 12/16 500 (caps só em rótulos de seção, +0,04em).

## 4. Espaçamento, forma, elevação
- Base 4 px: `--esp-1..8` = 4, 8, 12, 16, 20, 24, 32, 48.
- Raio: 8 (chips, inputs), 12 (cards), 20 (folhas/modais), 999 (pílulas).
- Sombra única leve em cards no claro; no escuro, só borda.
- Toque mínimo 44×44 px; margem lateral 16 px (mobile), grid 12 col / 24 px (desktop, largura máx. 1200 px).
- Navegação: barra inferior de 5 itens no mobile; barra lateral fixa no desktop.

## 5. Componentes
- **Card de KPI**: rótulo (legenda) → valor display (compacto) → delta vs. mês anterior com seta e cor semântica. Taxa de poupança mostra faixa (<0 vermelho, 0–10 atenção, 10–20 bom, >20 ótimo).
- **Lista de transações**: linha 56 px: ícone da categoria · estabelecimento + categoria/data (texto-3) · valor completo à direita. Receita em positivo com "+"; despesa em texto normal (não vermelho).
- **Chip de categoria**: pílula 28 px, ponto colorido + nome. Estado "A classificar" com borda tracejada.
- **Barra de orçamento**: trilho 8 px; preenchimento na cor da categoria até 80%, atenção 80–100%, negativo >100% com valor excedente. Texto "R$ 820 de R$ 1,0 mil".
- **Barras receitas × despesas**: 6 meses, barras agrupadas (receita = positivo, despesa = texto-2), mês atual realçado, linha zero, valores compactos no topo só no mês selecionado.
- **Donut por categoria**: espessura 14% do raio, total no centro, máx. 6 fatias + "Outras"; legenda ordenada por valor, com % e valor.
- **Calendário/cronograma**: grade 7 col (dom–sáb); célula mostra dia, gasto do dia (compacto) e marcador de conta a vencer (ponto atenção) ou receita (ponto positivo). Hoje com anel primário. Toque abre lista do dia; abaixo, linha do saldo projetado.
- **Upload dropzone**: área tracejada + "Arraste OFX, CSV ou PDF" + "Escolher arquivo"; estados: vazio, arrastando, processando (etapas), concluído (resumo), erro (como exportar no banco).
- **Revisão de categoria**: card por transação com descrição original (mono, texto-3), estabelecimento normalizado, valor, chip de sugestão com confiança; ações "Confirmar", "Trocar" (select) e opção "Sempre categorizar X assim" (cria regra).
- **Alerta/insight**: faixa com ícone, frase curta com número, ação opcional.
- **Semáforo (consultor)**: ponto 10 px + rótulo textual (Saudável / Atenção / Crítico).

## 6. Formatação
- **Compacto (KPIs, gráficos, calendário, consultor)** — sempre o mesmo padrão:
  `< 1.000` → `R$ 980` · `1.000–999.999` → `R$ 1,2 mil` (1 casa, sempre: `R$ 12,0 mil`) · `≥ 1 mi` → `R$ 3,4 mi` · `≥ 1 bi` → `R$ 1,2 bi`. Arredondamento half-up.
- **Completo (listas, revisão, detalhes)**: `R$ 1.234,56` (`Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'})`).
- Negativo: sinal de menos tipográfico antes do símbolo: `−R$ 1,2 mil`. Receita em lista: `+R$ 9.800,00`.
- Percentual: 1 casa com vírgula, `18,4%`; deltas `▲ 12,0%`.
- Alinhamento: valores sempre à direita, `tabular-nums`, sem quebra de linha (`white-space:nowrap`).
- Datas: lista `16 dez` / cabeçalho `Terça, 16 de dezembro` / competência `dezembro de 2026` / tabelas `16/12/2026`. Semana começa no domingo.

## 7. Fluxos
1. **Onboarding** (3 passos + consentimento): objetivo (organizar, sair das dívidas, investir) → renda mensal e perfil (define meta de reserva 3/6/12 meses) → contas/bancos → consentimento LGPD destacado (com/sem consultor). CTA final: "Enviar primeiro extrato".
2. **Upload de extrato**: escolher conta → dropzone → processamento em etapas → resumo ("148 transações, 12 duplicadas ignoradas, 9 a classificar") → "Revisar agora".
3. **Revisão de categorias**: fila das "A classificar" ordenada por valor; confirmar em 1 toque; trocar via select; criar regra; contador de progresso; ao zerar → Dashboard.
4. **Dashboard**: saldo do mês → receitas/despesas/taxa de poupança → projeção do mês e gasto diário disponível → insight automático → 50/30/20 → donut → barras 6 meses → radar de assinaturas.
5. **Cronograma**: calendário do mês, contas a vencer em 7 dias no topo, detalhe do dia, saldo projetado no fim do mês com aviso se negativo.
6. **Metas**: reserva de emergência (meses cobertos vs. meta) primeiro; demais metas com progresso, prazo e aporte mensal necessário = (alvo − saldo) / meses restantes.
7. **Modo consultor**: lista de clientes com semáforo, taxa de poupança, dívida/renda e reserva; filtro por status; abrir cliente (somente leitura, acesso registrado em log); "Gerar relatório PDF".

## 8. Tokens CSS
```css
:root{
  --cor-fundo:#F6F7F9; --cor-superficie:#FFFFFF; --cor-superficie-2:#F1F3F6; --cor-borda:#E2E6EC;
  --cor-texto:#0F172A; --cor-texto-2:#475569; --cor-texto-3:#5A6678;
  --cor-primaria:#1D3A6E; --cor-primaria-hover:#16305C; --cor-primaria-suave:#E8EEF8; --cor-sobre-primaria:#FFFFFF;
  --cor-acento:#8A6420; --cor-acento-suave:#F6EEDD;
  --cor-positivo:#15803D; --cor-positivo-suave:#DCFCE7;
  --cor-negativo:#B91C1C; --cor-negativo-suave:#FEE2E2;
  --cor-atencao:#B45309;  --cor-atencao-suave:#FEF3C7;
  --cor-foco:#2563EB; --cor-sombra:0 1px 2px rgba(15,23,42,.06),0 4px 12px rgba(15,23,42,.05);
  --fonte:Inter,-apple-system,"Segoe UI",Roboto,system-ui,sans-serif;
  --esp-1:4px;--esp-2:8px;--esp-3:12px;--esp-4:16px;--esp-5:20px;--esp-6:24px;--esp-7:32px;--esp-8:48px;
  --raio-p:8px;--raio-m:12px;--raio-g:20px;
}
[data-theme=dark]{
  --cor-fundo:#0B1020; --cor-superficie:#121A2B; --cor-superficie-2:#1A2438; --cor-borda:#26324A;
  --cor-texto:#E6E9EF; --cor-texto-2:#A3AEC2; --cor-texto-3:#8391A8;
  --cor-primaria:#8DB4F2; --cor-primaria-hover:#A9C7F6; --cor-primaria-suave:rgba(141,180,242,.14); --cor-sobre-primaria:#0B1020;
  --cor-acento:#D9B26A; --cor-acento-suave:rgba(217,178,106,.14);
  --cor-positivo:#4ADE80; --cor-positivo-suave:rgba(74,222,128,.14);
  --cor-negativo:#F87171; --cor-negativo-suave:rgba(248,113,113,.14);
  --cor-atencao:#FBBF24;  --cor-atencao-suave:rgba(251,191,36,.14);
  --cor-foco:#8DB4F2; --cor-sombra:none;
}
```
Cores de categoria: geradas a partir de `categorias.json` como `--cat-<id>` (ex.: `--cat-moradia:#2563EB`).

## 9. Pendências de marca (Thierry)
@ do Instagram e nome final do app · logo (SVG) · cor primária e acento da marca (rever contraste AA ao trocar) · fonte da marca, se houver licença · tom de voz dos insights · rodapé do relatório PDF do consultor.
