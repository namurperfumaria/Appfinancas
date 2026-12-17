# No Centavo — controle de gastos com upload de extrato

> Nome do app: **No Centavo**, por Thierry Finanças. O repositório continua `appfinancas`.

App web (PWA) para **controle de gastos a partir do extrato bancário**: você importa o OFX/CSV do banco, o app
**categoriza por estabelecimento** (iFood, Uber, Netflix, Enel…), separa **receitas**, despesas, aportes e
transferências, e mostra um **cronograma mensal** (calendário de gastos e contas recorrentes a vencer),
taxa de poupança, 50/30/20, assinaturas e reserva de emergência.

Feito para o **Thierry** e para os **clientes da consultoria** de organização financeira: o cliente importa
os extratos, o consultor acompanha (modo consultor somente leitura na migração para Supabase). No futuro, os
dados chegam automaticamente via **Open Finance Brasil** (agregador Pluggy/Belvo), sem upload manual.

> **MVP sem backend:** os dados ficam **apenas no navegador** (localStorage), atrás de interfaces de
> repositório (`TransactionRepository` etc.) prontas para trocar por Supabase/Postgres.

## O que já funciona

- **Importar extrato** (arrastar e soltar): OFX 1.x (SGML) e 2.x (XML); CSV com detecção de separador
  (`;`, `,`, tab), datas `dd/mm/aaaa` e `aaaa-mm-dd`, valores `1.234,56` e `-1234.56`, colunas de crédito/débito
  separadas e perfis de Nubank (conta e fatura), Itaú, Inter, Bradesco, BB, Santander e C6. PDF: interface
  definida, implementação na v1.1.
- **Deduplicação** por `FITID` ou data + valor + descrição normalizada (reimportar não duplica).
- **Categorização automática** com `docs/categorias.json`: limpeza (PAG\*, MP\*, STONE\*, PIX ENVIADO…), regra do
  usuário (aprende com a correção), regras globais (`comeca` > `contem`, padrão mais longo vence, palavras curtas
  como palavra inteira), heurísticas (PIX para o próprio titular, pareamento de transferências entre contas) e
  “A classificar”. Fatura e transferências próprias são neutras.
- **Recorrências e assinaturas** (valor ±5%, mensal), com alerta de aumento de preço.
- **Métricas**: receitas, despesas, fluxo de caixa, sobra para investir, taxa de poupança, 50/30/20, gastos por
  categoria, projeção do mês, reserva de emergência em meses, comprometimento com dívida.
- **Telas**: Painel (selo “Mês fechado” quando não há nada a classificar), Importar extrato, Revisão de categorias
  (“lembrar para este estabelecimento”), Transações (filtros, agrupadas por dia), Cronograma mensal e **Metas**
  (reserva de emergência em meses de custo de vida + metas livres com aporte mensal necessário). Design system de
  `docs/02-design-system.md` (tokens em `app/globals.css`), marca “Mira”, tema claro/escuro, barra inferior no celular e
  lateral no desktop, instalável (PWA).
- **Páginas legais (rascunho)**: `/termos` e `/privacidade` — revisar com advogado antes de publicar.
- **LGPD no MVP**: dados não saem do dispositivo; exportar (JSON) e excluir tudo na tela de importação.
- Botão **“Carregar dados de exemplo”** (extratos fictícios em `public/exemplos/`).

## Como rodar

Requisitos: Node.js 20.9+ (testado com Node 22).

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # testes (Vitest)
npx tsc --noEmit     # checagem de tipos
npm run build && npm start   # produção
npm run gerar-exemplos       # regenera os extratos fictícios de public/exemplos/
npm run gerar-icones         # regenera favicon/ícones PWA a partir de docs/marca/ (usa sharp)
```

Variáveis de ambiente: copie `.env.example` para `.env.local`. **Nenhuma é necessária no MVP**; elas serão usadas
na migração para Supabase e na categorização assistida por IA (v2).

## Estrutura de pastas

```
app/                      # Next.js App Router (telas)
  page.tsx                # Painel (KPIs, receitas x despesas, categorias, 50/30/20, assinaturas)
  importar/               # Upload de extrato + "Seus dados" (titular, reserva, exportar/excluir)
  revisao/                # Revisão de categorias
  transacoes/             # Lista com filtros
  cronograma/             # Calendário mensal de gastos e previstos
  manifest.ts, icon.svg   # PWA
components/               # AppShell, gráficos, seletores, hook de dados
lib/
  domain/types.ts         # Tipos de domínio (ParsedTransaction, Transaction, UserRule…)
  parsers/                # OFX, CSV, stub de PDF, utilitários de data/valor/encoding
  categorization/         # Normalização, motor de regras, dedup, transferências, recorrências, pipeline
  metrics/                # Fórmulas do plano de produto (§3)
  goals/                  # Metas: reserva de emergência e aporte mensal necessário
  format/brl.ts           # Formatação BRL (Intl pt-BR) e compacta ("R$ 1,2 mil", "R$ 3,4 mi")
  integrations/           # BankDataProvider (upload manual + stubs Open Finance Pluggy/Belvo)
  repositories/           # Interfaces + implementação localStorage/memória
  services/finance.ts     # Casos de uso: importar, corrigir categoria, exemplos, exportar/excluir
supabase/schema.sql       # Modelo de dados Postgres com RLS (cliente e consultor)
public/exemplos/          # Extratos fictícios (CSV Nubank, OFX Itaú)
public/sw.js              # Service worker mínimo (app shell offline)
scripts/gerar-exemplos.mjs
tests/                    # Vitest + fixtures de extratos fictícios
docs/                     # Plano de produto, design system, arquitetura, taxonomia
```

## Roadmap

| Fase | Escopo |
|---|---|
| **MVP (v1)** | Upload OFX/CSV multi-banco, dedup, categorização por regras + aprendizado, recorrências, painel, cronograma, revisão. **Próximos passos do MVP:** Supabase (auth e-mail/senha + 2FA, consentimento LGPD), modo consultor básico (convite, leitura revogável, semáforo, relatório PDF), metas, PDF Nubank/Itaú (v1.1). |
| **v2** | Open Finance via agregador (Pluggy/Belvo), categorização assistida por IA com nível de confiança (Claude API), insights automáticos e push, orçamento por categoria, visão familiar, app nativo (Expo), regras compartilhadas na carteira do consultor. |
| **v3** | Patrimônio consolidado (B3/Open Finance), IR (informe, carnê-leão), simuladores, parcerias e API para outros consultores. |

## Documentação

- [docs/01-plano-produto.md](docs/01-plano-produto.md) — personas, taxonomia, métricas, escopo, LGPD
- [docs/02-design-system.md](docs/02-design-system.md) — design system (tokens que substituirão as variáveis CSS de `app/globals.css`)
- [docs/03-arquitetura.md](docs/03-arquitetura.md) — arquitetura, modelo de dados, migração para Supabase, segurança
- [docs/04-analise-cobranca-nome.md](docs/04-analise-cobranca-nome.md) — análise do MVP (validações, lacunas, riscos), modelo de cobrança e opções de nome
- [docs/categorias.json](docs/categorias.json) — taxonomia e regras consumidas pelo motor de categorização
- [docs/prototipo/](docs/prototipo/) — protótipo visual

## Limitações conhecidas (MVP)

- Dados só no navegador atual (sem sincronização entre dispositivos; limpar o navegador apaga tudo).
- Sem login nem modo consultor até a migração para Supabase.
- PDF ainda não suportado (exporte OFX/CSV no app do banco).
- Recorrências precisam de pelo menos 2 meses de extrato; contas com valor muito variável (ex.: energia) podem
  não ser detectadas pela tolerância de ±5%.
