# 03 — Arquitetura

## 1. Stack

| Camada | MVP | Produção |
|---|---|---|
| Front-end | Next.js 16 (App Router), React 19, TypeScript estrito, CSS com variáveis (tokens do design system), PWA | igual |
| Dados | `localStorage` atrás de `lib/repositories` | Supabase (Postgres + RLS) |
| Auth | — | Supabase Auth (e-mail/senha + 2FA) |
| Domínio | `lib/parsers`, `lib/categorization`, `lib/metrics`: TS puro, testado com Vitest | igual |
| Integrações | `BankDataProvider` (upload manual) | Pluggy/Belvo, Claude API (v2) |
| Deploy | — | Vercel + Supabase (`sa-east-1`) |

## 2. Diagrama

```
Navegador (PWA)                              Servidor (pós-migração)
Telas ─► services/finance.ts                 Vercel: rotas /api/categorizar-ia,
          parsers ─► categorization ─► metrics       /api/open-finance/webhook, PDF
          │                                          │ service role
          ▼                                          ▼
     Repositories ── KvRepositories (MVP)      Supabase: Postgres + RLS + Auth
                  └─ SupabaseRepositories ──► (anon key + JWT do usuário)
                                               ▲ v2: Pluggy / Belvo
```

## 3. Modelo de dados (`supabase/schema.sql`)

- **usuario** (1:1 `auth.users`): papel (cliente/consultor/admin), nome do titular (PIX próprio), metas 50/30/20, datas de consentimento.
- **conta**: tipo (corrente, cartão, investimento, reserva), número mascarado, saldo, `eh_reserva`.
- **transacao**: data, descrição bruta e normalizada, valor com sinal, categoria, origem (usuário/regra/heurística/IA), confiança, estabelecimento, `fit_id`, `unique (conta_id, chave_dedup)`.
- **categoria** (de `docs/categorias.json`), **estabelecimento**, **regra_usuario** (por estabelecimento + sentido; `consultor_id` para regras da carteira), **recorrencia**, **meta**, **consultor_acesso** (convite, aceite, revogação) e **log_acesso** (imutável).
- RLS: dono faz tudo; consultor só lê via `pode_ler()` com acesso ativo. Testado em Postgres 16 (leitura do consultor, bloqueio de escrita, revogação).

## 4. Importação e categorização

1. Arquivo lido no navegador (UTF-8 ou Windows-1252); nada é enviado.
2. `ofxParser` (SGML/XML) ou `csvParser` (separador, aliases de cabeçalho, perfil por banco, crédito/débito, inversão em fatura) → `{date, description, amount, accountId, fitId?}`.
3. Dedup por `fitId` ou data + valor + descrição normalizada (`#n` para repetições legítimas).
4. Motor: limpeza → regra do usuário → PIX para o titular → regras globais (`comeca` > `contem`, mais longo vence, palavra inteira para termos curtos, respeito ao sentido) → heurísticas PIX → "A classificar".
5. Pós-processamento: pareia transferências entre contas próprias e marca recorrências (±5%, mensal).
6. Revisão com "lembrar" cria `regra_usuario` e reaplica ao estabelecimento.

## 5. Migração para Supabase + auth

1. Aplicar `schema.sql`; seed de `categoria` a partir do JSON.
2. `SupabaseRepositories` com as interfaces de `lib/repositories/types.ts`; `getRepositories()` escolhe quando `SUPABASE_URL` existir. Telas não mudam.
3. Cadastro/login, 2FA, aceite de termos e consentimentos.
4. Primeiro login: oferecer enviar os dados locais (`exportAllData`) e limpar o navegador.
5. Modo consultor: cliente convida, consultor aceita, leitura por RLS, revogação imediata; cada tela do consultor chama `registrar_acesso()`.
6. Parse continua no cliente; gravação com `on conflict (conta_id, chave_dedup) do nothing`.

## 6. Deploy

Vercel (preview por PR, produção na `main`) + Supabase em São Paulo com backups e PITR. CI: `npm test`, `npx tsc --noEmit`, `npm run build`. Adicionar CSP estrita.

## 7. Segurança e LGPD

- TLS e AES-256 em repouso; conta mascarada; nunca pedir senha bancária; `service_role` só no servidor.
- Consentimento específico para o consultor e para marketing; Open Finance com finalidade e prazo (até 12 meses).
- Minimização: extrato processado no navegador e descartado.
- Direitos do titular: exportar e excluir tudo (já no MVP); no Supabase, excluir `auth.users` apaga em cascata; revogar consultor a qualquer momento.
- Pendências: RIPD, DPO, DPAs (nuvem, agregador, IA), plano de incidentes.

## 8. Claude API (v2)

- **Categorização assistida** só para "A classificar" ou baixa confiança, em rota de servidor. Envia apenas descrição normalizada, sentido e faixa de valor (sem nome, CPF, conta ou saldo) e recebe JSON (`categoria_id`, `estabelecimento`, `confianca`).
- **Modelos**: `claude-haiku-5-5` para volume (em lote) e `claude-sonnet-5-5` para casos ambíguos e insights em linguagem simples. Abaixo de 0,8 de confiança, o usuário confirma e a confirmação vira regra.
- `ANTHROPIC_API_KEY` só no servidor; DPA e cláusulas de transferência internacional antes de ativar; IA desligável por usuário.
