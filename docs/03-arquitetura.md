# 03 — Arquitetura

## 1. Stack

| Camada | Modo local (sem variáveis) | Modo nuvem (`NEXT_PUBLIC_SUPABASE_*` definidas) |
|---|---|---|
| Front-end | Next.js 16 (App Router), React 19, TypeScript estrito, CSS com variáveis (tokens do design system), PWA | igual |
| Dados | `KvRepositories` (localStorage) | `SupabaseRepositories` (Postgres + RLS via `@supabase/supabase-js`) |
| Auth | — (aviso "Dados só neste navegador") | Supabase Auth via `@supabase/ssr`: e-mail/senha, link mágico, recuperação; `proxy.ts` protege as rotas (2FA no roadmap) |
| Domínio | `lib/parsers`, `lib/categorization`, `lib/metrics`: TS puro, testado com Vitest | igual |
| Integrações | `BankDataProvider` (upload manual) | Pluggy/Belvo, Claude API (v2) |
| Deploy | — | Vercel + Supabase (`sa-east-1`) |

## 2. Diagrama

```
Navegador (PWA)                                   Vercel (Next.js)
Telas ─► useFinanceData / services/finance.ts     proxy.ts: renova sessão (cookies) e
   │        parsers ─► categorization ─► metrics           redireciona p/ /entrar sem login
   │ RepositoriesContext (padrão: getRepositories) /auth/confirm: token_hash | code → sessão
   ▼                                                v2: /api/categorizar-ia, webhooks, PDF
getRepositories() ── fábrica createRepositories()
   ├─ modo local:  KvRepositories (localStorage)
   └─ modo nuvem:  SupabaseRepositories ─────────► Supabase sa-east-1: Postgres + RLS + Auth
modo consultor: readOnlyRepositories(             (anon key + JWT do usuário; service role
   SupabaseRepositories(ownerId = cliente))         nunca no navegador)
modo demonstração: readOnly(Kv em memória)        ▲ v2: Pluggy / Belvo
```

## 3. Modelo de dados (`supabase/schema.sql`)

- **usuario** (1:1 `auth.users`, criado pelo gatilho `criar_usuario_no_cadastro`): papel (cliente/consultor/admin), nome do titular (PIX próprio), metas 50/30/20, meta e saldo da reserva, tema, datas de consentimento (termos gravado com `now()` do servidor no cadastro; consultor no primeiro convite). Papel, e-mail e consentimentos não são editáveis pela API (gatilho `proteger_campos_usuario`).
- **conta**: tipo (corrente, cartão, investimento, reserva), número mascarado, saldo, `eh_reserva`.
- **transacao**: data, descrição bruta e normalizada, valor com sinal, categoria, origem (usuário/regra/heurística/IA), confiança, estabelecimento, `fit_id`, `recorrente`, `extraordinaria`, `unique (conta_id, chave_dedup)`.
- **categoria** (de `docs/categorias.json`), **estabelecimento**, **regra_usuario** (por estabelecimento + sentido; `consultor_id` para regras da carteira), **recorrencia**, **meta**, **consultor_acesso** (convite, aceite, revogação) e **log_acesso** (imutável).
- RLS: dono faz tudo; consultor só lê via `pode_ler()` (acesso ativo, não revogado, papel consultor/admin). `consultor_acesso` não aceita escrita direta: convite, aceite, recusa e revogação passam por funções `security definer` (`convidar_consultor`, `aceitar_convite`, `recusar_convite`, `revogar_consultor`); listas com nome/e-mail por `meus_consultores`, `meus_clientes`, `meu_log_acesso`; `registrar_acesso` grava o log (falha se não autorizado).
- Testes de RLS: `npm run test:rls` aplica `schema.sql` (duas vezes, idempotência) + `seed.sql` num Postgres 16 temporário com um stub de `auth` (`supabase/tests/`) e verifica 11 cenários: cadastro/consentimento, isolamento entre clientes, bloqueio de autopromoção, consultor sem convite/pendente sem leitura, convite não adulterável, leitura sem escrita após aceite, log visível e imutável, revogação imediata, reconvite exige novo aceite, ex-consultor perde acesso.

### Mapeamento domínio ↔ tabelas (`lib/repositories/supabase.ts`)

| Domínio | Tabela/colunas |
|---|---|
| `Transaction` | `transacao`: `date→data`, `description→descricao`, `normalizedDescription→descricao_normalizada`, `amount→valor`, `accountId→conta_id`, `categoryId→categoria_id`, `categorySource→origem_categoria`, `merchantKey/merchant→estabelecimento_chave/nome`, `fitId→fit_id`, `dedupKey→chave_dedup`, `importId→importacao_id`, `recurring→recorrente`, `extraordinary→extraordinaria`, `createdAt→criado_em` |
| `Account` | `conta`: `nome`, `banco`, `tipo`, `saldo`, `ehReserva→eh_reserva` |
| `UserRule` | `regra_usuario`: `merchantKey→estabelecimento_chave`, `direction→sentido`, `categoryId→categoria_id`, `merchant→nome_estabelecimento` (upsert substitui a do mesmo estabelecimento + sentido, como no Kv) |
| `Settings` | `usuario`: `holderName→nome_titular_pix`, `reserveBalance→saldo_reserva`, `reserveTargetMonths→meta_reserva_meses`, `targets→meta_necessidades/desejos/poupanca`, `theme→tema` |
| `Goal` | `meta`: `valorAlvo→valor_alvo`, `valorAtual→valor_atual`, `prazo`, `tipo`, `criadoEm→criado_em` |

- Ids: UUIDs do navegador passam direto; ids legíveis (ex.: `exemplo-nubank`) viram UUID v5 determinístico de (dono + id) (`lib/repositories/ids.ts`), então o mesmo id local aponta sempre para a mesma linha.
- Leituras paginadas (PostgREST limita 1000 linhas por requisição); escritas em lotes de 500; `addMany` usa `on conflict (conta_id, chave_dedup) do nothing`; toda consulta filtra por `usuario_id` além do RLS.

## 4. Importação e categorização

1. Arquivo lido no navegador (UTF-8 ou Windows-1252); nada é enviado.
2. `ofxParser` (SGML/XML) ou `csvParser` (separador, aliases de cabeçalho, perfil por banco, crédito/débito, inversão em fatura) → `{date, description, amount, accountId, fitId?}`.
3. Dedup por `fitId` ou data + valor + descrição normalizada (`#n` para repetições legítimas).
4. Motor: limpeza → regra do usuário → PIX para o titular → regras globais (`comeca` > `contem`, mais longo vence, palavra inteira para termos curtos, respeito ao sentido) → heurísticas PIX → "A classificar".
5. Pós-processamento: pareia transferências entre contas próprias e marca recorrências (±5%, mensal).
6. Revisão com "lembrar" cria `regra_usuario` e reaplica ao estabelecimento.

## 5. Supabase, auth e modo consultor (implementado)

1. **Modo** (`lib/supabase/config.ts`): local sem `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY`; nuvem com as duas. Passo a passo de ativação em [05-supabase-setup.md](05-supabase-setup.md).
2. **Fábrica** (`lib/repositories/index.ts`): `createRepositories()` escolhe `KvRepositories` ou `SupabaseRepositories` (dono = usuário da sessão); `getRepositories()` é o singleton das telas, descartado no login/logout (`resetRepositories`). Telas e serviços não mudaram de interface.
3. **Auth**: `/entrar` (senha ou link mágico, `shouldCreateUser: false`), `/cadastro` (aceite obrigatório de termos e privacidade + marketing opcional; metadados `aceite_termos`, `versao_termos`), `/recuperar-senha`, `/redefinir-senha`, `/sair`, `/auth/confirm` (verifica `token_hash` ou troca `code` por sessão; `next` só aceita caminho interno). `proxy.ts` (Next 16) renova a sessão com `getClaims()` e manda para `/entrar?proximo=…` quem não está logado; no modo local não faz nada. No modo local as telas de login explicam que a nuvem ainda não foi configurada e o app mostra "Dados só neste navegador".
4. **Migração** (`lib/repositories/migration.ts` + `components/MigrationBanner.tsx`): após o primeiro login, se houver dados no localStorage, o app oferece "Enviar meus dados deste navegador para a nuvem". Contas por id; lançamentos deduplicados por conta + `chave_dedup` (contra a nuvem e entre si); regras e configurações da nuvem prevalecem; metas sem repetir. A cópia local só é apagada se o usuário pedir.
5. **Modo consultor**: cliente em `/configuracoes/consultor` convida por e-mail (pendente), revoga a qualquer momento e vê o registro de acessos. Consultor (papel definido por SQL) em `/consultor` aceita/recusa convites e vê a carteira com semáforo (`lib/consultor/semaforo.ts`, limiares do plano/protótipo: crítico se poupança < 0%, dívida/renda > 40% ou reserva < 1 mês; atenção se poupança < 10%, dívida/renda > 30% ou reserva < 3 meses; calculado com `lib/metrics` e `lib/goals` no último mês com receita). `/consultor/[clienteId]` reutiliza Painel, Transações, Cronograma e Metas via `RepositoriesContext` com `readOnlyRepositories(SupabaseRepositories(ownerId = cliente))`; controles de edição somem e qualquer escrita lança `ReadOnlyError` (o RLS também bloqueia). Cada abertura chama `registrar_acesso('abertura_painel')`; a carteira registra `leitura_resumo` uma vez por sessão do navegador.
6. **Demonstração**: no modo local, `/consultor` mostra 3 clientes fictícios (marcados "Exemplo", gerados em memória por `lib/consultor/demo.ts`, um de cada cor).
7. Parse continua no cliente; nada do arquivo do extrato vai para o servidor, só os lançamentos categorizados.
8. Pendências: 2FA/TOTP, relatório PDF do consultor, notas/tarefas, convite para consultor ainda sem conta, exclusão da conta pela própria tela (hoje: excluir dados + suporte apaga `auth.users`).

## 6. Deploy

Vercel (preview por PR, produção na `main`) + Supabase em São Paulo com backups e PITR. Variáveis `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` (entram no build). CI: `npm test`, `npx tsc --noEmit`, `npm run build`, `npm run test:rls` (precisa de Postgres 15+). Adicionar CSP estrita (liberando `connect-src` para o domínio do Supabase). Checklist completo em [05-supabase-setup.md](05-supabase-setup.md#7-checklist-de-deploy).

## 7. Segurança e LGPD

- TLS e AES-256 em repouso; conta mascarada; nunca pedir senha bancária; `service_role` só no servidor.
- Consentimento específico para o consultor e para marketing; Open Finance com finalidade e prazo (até 12 meses).
- Minimização: extrato processado no navegador e descartado.
- Direitos do titular: exportar e excluir tudo (local e nuvem, mesma tela); no Supabase, excluir `auth.users` apaga em cascata; revogar consultor a qualquer momento, com log de acessos visível ao titular.
- Auth: senha mínima de 8 caracteres com letras e dígitos; confirmação de e-mail; mensagens genéricas no login/recuperação (não revelam se o e-mail existe); redirecionamentos só para caminhos internos.
- Pendências: RIPD, DPO, DPAs (nuvem, agregador, IA), plano de incidentes.

## 8. Claude API (v2)

- **Categorização assistida** só para "A classificar" ou baixa confiança, em rota de servidor. Envia apenas descrição normalizada, sentido e faixa de valor (sem nome, CPF, conta ou saldo) e recebe JSON (`categoria_id`, `estabelecimento`, `confianca`).
- **Modelos**: `claude-haiku-5-5` para volume (em lote) e `claude-sonnet-5-5` para casos ambíguos e insights em linguagem simples. Abaixo de 0,8 de confiança, o usuário confirma e a confirmação vira regra.
- `ANTHROPIC_API_KEY` só no servidor; DPA e cláusulas de transferência internacional antes de ativar; IA desligável por usuário.
