# No Centavo — controle de gastos com upload de extrato

> Nome do app: **No Centavo**, por Thierry Finanças. O repositório continua `appfinancas`.

App web (PWA) para **controle de gastos a partir do extrato bancário**: você importa o OFX/CSV do banco, o app
**categoriza por estabelecimento** (iFood, Uber, Netflix, Enel…), separa **receitas**, despesas, aportes e
transferências, e mostra um **cronograma mensal** (calendário de gastos e contas recorrentes a vencer),
taxa de poupança, 50/30/20, assinaturas e reserva de emergência.

Feito para o **Thierry** e para os **clientes da consultoria** de organização financeira: o cliente importa
os extratos, o consultor acompanha em **modo consultor somente leitura** (convite, revogação e log de acessos). No
futuro, os dados chegam automaticamente via **Open Finance Brasil** (agregador Pluggy/Belvo), sem upload manual.

> **Dois modos, mesmo código:**
> - **Local** (padrão, sem variáveis de ambiente): sem login, dados **apenas no navegador** (localStorage), com o aviso
>   discreto "Dados só neste navegador". O modo consultor abre em **demonstração** com 3 clientes fictícios.
> - **Nuvem** (com `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY`): login obrigatório (Supabase Auth),
>   dados no Postgres com RLS, migração dos dados do navegador no primeiro login e modo consultor real.
>   Como ativar: [docs/05-supabase-setup.md](docs/05-supabase-setup.md).

## O que já funciona

- **Lançamento manual** (desde 17/12/2026, tela `/lancar`): gasto ou entrada, valor, descrição com categoria
  sugerida (e "lembrar categoria"), data, conta ou cartão, compra **parcelada** (uma parcela por mês) e **gasto fixo**
  mensal (3 a 36 meses). Editar e excluir em Lançamentos, com "só este / este e os próximos / todos".
  A importação de arquivos saiu do app (`/importar` redireciona); o código dos leitores OFX/CSV/PDF continua em
  `lib/parsers/` para uso futuro e para os dados de exemplo.
- **Importar extrato** (arrastar e soltar): OFX 1.x (SGML) e 2.x (XML); CSV com detecção de separador
  (`;`, `,`, tab), datas `dd/mm/aaaa` e `aaaa-mm-dd`, valores `1.234,56` e `-1234.56`, colunas de crédito/débito
  separadas e perfis de Nubank (conta e fatura), Itaú, Inter, Bradesco, BB, Santander e C6. **PDF** de fatura
  de cartão e de extrato (leitor genérico de linhas: data, descrição, valor e saldo; aceita PDF com senha, lido
  no navegador sem enviar o arquivo).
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
- **LGPD**: no modo local os dados não saem do dispositivo; exportar (JSON) e excluir tudo na tela de importação
  (vale também para a nuvem).
- **Conta (modo nuvem)**: `/entrar` (e-mail + senha ou link mágico), `/cadastro` (aceite de termos e privacidade com data
  do consentimento gravada no servidor), `/recuperar-senha`, `/redefinir-senha`, `/sair`; rotas do app protegidas por
  `proxy.ts`. No modo local essas telas explicam que a nuvem ainda não foi configurada.
- **SupabaseRepositories**: mesmas interfaces do localStorage, mapeando para `supabase/schema.sql`; fábrica escolhe Kv ou
  Supabase pelo ambiente. **Migração**: após o primeiro login, "Enviar meus dados deste navegador para a nuvem"
  (deduplica por `chave_dedup`).
- **Modo consultor**: o cliente convida o consultor por e-mail em `/configuracoes/consultor`, revoga quando quiser e vê
  o log de acessos; o consultor vê em `/consultor` a carteira com **semáforo** (poupança, dívida/renda, meses de
  reserva; limiares em `lib/consultor/semaforo.ts`) e abre o painel do cliente **somente leitura** (as mesmas telas),
  com cada abertura registrada.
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
npm run gerar-seed           # regenera supabase/seed.sql (categorias) a partir de docs/categorias.json
npm run test:rls             # aplica schema + seed num Postgres 15+ local temporário e testa o RLS
```

Variáveis de ambiente: copie `.env.example` para `.env.local`. **Nenhuma é necessária no modo local.** Para o modo
nuvem: `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` (nunca a `service_role`). `ANTHROPIC_API_KEY` só
na v2 (categorização assistida por IA, no servidor).

## Estrutura de pastas

```
app/                      # Next.js App Router (telas)
  page.tsx                # Painel (KPIs, receitas x despesas, categorias, 50/30/20, assinaturas)
  importar/               # Upload de extrato + "Seus dados" (titular, reserva, exportar/excluir)
  revisao/                # Revisão de categorias
  transacoes/             # Lista com filtros
  cronograma/             # Calendário mensal de gastos e previstos
  metas/                  # Reserva de emergência e metas livres
  entrar/ cadastro/ recuperar-senha/ redefinir-senha/ sair/   # Auth (modo nuvem)
  auth/confirm/route.ts   # Retorno dos e-mails do Supabase (token_hash ou code → sessão)
  configuracoes/          # Conta e privacidade; consultor/ = convidar, revogar, log de acessos
  consultor/              # Carteira com semáforo; [clienteId]/ = telas do cliente somente leitura
  manifest.ts, icon.svg   # PWA
proxy.ts                  # Next 16: renova sessão e protege rotas no modo nuvem (transparente no local)
components/               # AppShell, AuthProvider, RepositoriesContext, MigrationBanner, gráficos, hook de dados
lib/
  domain/types.ts         # Tipos de domínio (ParsedTransaction, Transaction, UserRule…)
  parsers/                # OFX, CSV, PDF (pdfjs no navegador), utilitários de data/valor/encoding
  categorization/         # Normalização, motor de regras, dedup, transferências, recorrências, pipeline
  metrics/                # Fórmulas do plano de produto (§3)
  goals/                  # Metas: reserva de emergência e aporte mensal necessário
  format/brl.ts           # Formatação BRL (Intl pt-BR) e compacta ("R$ 1,2 mil", "R$ 3,4 mi")
  integrations/           # BankDataProvider (upload manual + stubs Open Finance Pluggy/Belvo)
  repositories/           # Interfaces + Kv (localStorage/memória) + Supabase + somente leitura + migração + fábrica
  supabase/               # Modo local/nuvem, clientes do navegador/servidor, mensagens de erro do Auth
  consultor/              # Semáforo (limiares), carteira, convites/log (RPC) e clientes de demonstração
  services/finance.ts     # Casos de uso: importar, corrigir categoria, exemplos, exportar/excluir
supabase/schema.sql       # Modelo de dados Postgres com RLS (cliente e consultor), funções e gatilhos
supabase/seed.sql         # Categorias (gerado de docs/categorias.json)
supabase/tests/           # Stub do auth + testes de RLS (npm run test:rls)
public/exemplos/          # Extratos fictícios (CSV Nubank, OFX Itaú)
public/sw.js              # Service worker mínimo (app shell offline)
scripts/                  # gerar-exemplos, gerar-icones, gerar-seed, testar-rls.sh
tests/                    # Vitest + fixtures de extratos fictícios
docs/                     # Plano de produto, design system, arquitetura, taxonomia
```

## Roadmap

| Fase | Escopo |
|---|---|
| **MVP (v1)** | Upload OFX/CSV multi-banco, dedup, categorização por regras + aprendizado, recorrências, painel, cronograma, revisão, metas, Supabase (auth e-mail/senha e link mágico, consentimento LGPD, RLS), modo consultor básico (convite, leitura revogável, semáforo, log). **Próximos passos:** ativar o projeto Supabase ([docs/05](docs/05-supabase-setup.md)), 2FA, relatório PDF do consultor, validar o leitor de PDF com faturas reais de cada banco. |
| **v2** | Open Finance via agregador (Pluggy/Belvo), categorização assistida por IA com nível de confiança (Claude API), insights automáticos e push, orçamento por categoria, visão familiar, app nativo (Expo), regras compartilhadas na carteira do consultor. |
| **v3** | Patrimônio consolidado (B3/Open Finance), IR (informe, carnê-leão), simuladores, parcerias e API para outros consultores. |

## Documentação

- [docs/01-plano-produto.md](docs/01-plano-produto.md) — personas, taxonomia, métricas, escopo, LGPD
- [docs/02-design-system.md](docs/02-design-system.md) — design system (tokens que substituirão as variáveis CSS de `app/globals.css`)
- [docs/03-arquitetura.md](docs/03-arquitetura.md) — arquitetura, modelo de dados, migração para Supabase, segurança
- [docs/04-analise-cobranca-nome.md](docs/04-analise-cobranca-nome.md) — análise do MVP (validações, lacunas, riscos), modelo de cobrança e opções de nome
- [docs/05-supabase-setup.md](docs/05-supabase-setup.md) — passo a passo para criar o projeto Supabase (São Paulo), Auth, Vercel e checklist de deploy
- [docs/06-app-na-tela-de-inicio.md](docs/06-app-na-tela-de-inicio.md) — viabilidade e funcionamento do app na tela de início (PWA)
- [docs/categorias.json](docs/categorias.json) — taxonomia e regras consumidas pelo motor de categorização
- [docs/prototipo/](docs/prototipo/) — protótipo visual

## Limitações conhecidas (MVP)

- **Publicado** em https://nocentavo.vercel.app (Vercel, deploy a cada push em `main`), com Supabase `nocentavo`
  (região São Paulo, ref `ckuyvxfwiqeilwcebsib`) em modo nuvem. Ajustes de Auth (URL do site, e-mails em português)
  ficam no painel do Supabase: ver [docs/05-supabase-setup.md](docs/05-supabase-setup.md).
- **App na tela de início:** pronto como PWA (faixa de instalação para iPhone e Android). Ver
  [docs/06-app-na-tela-de-inicio.md](docs/06-app-na-tela-de-inicio.md).
- Modo consultor: o consultor precisa ter conta e `papel = 'consultor'` (definido por SQL) antes do convite; sem
  relatório PDF, notas ou 2FA ainda.
- PDF: lê PDFs com texto (os baixados do app ou site do banco). PDF escaneado ou foto não funciona (precisaria de
  OCR). Layouts muito diferentes podem precisar de ajuste: os testes usam PDFs fictícios gerados por
  `scripts/gerar-pdfs-teste.py`.
- Recorrências precisam de pelo menos 2 meses de extrato; contas com valor muito variável (ex.: energia) podem
  não ser detectadas pela tolerância de ±5%.
