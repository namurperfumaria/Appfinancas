# 05 — Ativar a nuvem (Supabase) e publicar na Vercel

Guia para o Thierry tirar o No Centavo do **modo local** (dados só no navegador) e ligar o **modo nuvem**
(login, dados no Postgres com RLS, modo consultor). Tempo estimado: 40–60 minutos.

> **Como o app decide o modo:** sem `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY`, ele roda em modo
> local (como hoje). Com as duas definidas **no build**, passa para o modo nuvem: login obrigatório nas telas do app,
> dados no Supabase. Nada mais precisa ser trocado no código.

---

## 1. Criar o projeto no Supabase

1. Acesse <https://supabase.com/dashboard> e crie uma conta (pode usar o GitHub).
2. **New project**:
   - **Name:** `no-centavo` (produção). Se quiser um ambiente de testes, crie outro: `no-centavo-staging`.
   - **Database password:** gere uma senha forte e guarde no gerenciador de senhas (não vai para o app).
   - **Region:** **South America (São Paulo) — `sa-east-1`** (dados no Brasil, menor latência, LGPD).
   - **Plano:** Free para validar; **Pro** antes de clientes pagantes (backups diários e PITR, sem pausa por inatividade).
3. Aguarde o projeto ficar pronto (1–2 min).

## 2. Criar as tabelas, regras de acesso (RLS) e categorias

1. No painel do projeto: **SQL Editor → New query**.
2. Cole **todo** o conteúdo de [`supabase/schema.sql`](../supabase/schema.sql) e clique em **Run**. Deve terminar sem erro
   (avisos "does not exist, skipping" são normais). O script é idempotente: pode rodar de novo em atualizações.
3. Nova query com o conteúdo de [`supabase/seed.sql`](../supabase/seed.sql) → **Run** (94 subcategorias de
   `docs/categorias.json`). Se a taxonomia mudar: `npm run gerar-seed` e rode o seed de novo.
4. Confira em **Table Editor**: tabelas `usuario`, `conta`, `transacao`, `regra_usuario`, `meta`, `consultor_acesso`,
   `log_acesso`, `categoria` (com 94 linhas) — todas com o selo **RLS enabled**.

> O que o schema garante (testado em Postgres 16 com `npm run test:rls`): cada usuário só vê os próprios dados;
> o consultor só **lê** clientes que o convidaram e cujo convite ele aceitou; a revogação corta o acesso na hora;
> ninguém consegue se promover a consultor pela API; o log de acessos não pode ser apagado nem forjado.

## 3. Configurar o Auth

Em **Authentication**:

### 3.1 URLs (Authentication → URL Configuration)

- **Site URL:** a URL de produção, ex.: `https://app.thierryfinancas.com.br` (ou `https://no-centavo.vercel.app` no início).
- **Redirect URLs** (uma por linha):
  - `https://app.thierryfinancas.com.br/**`
  - `https://*-SEU-TIME.vercel.app/**` (previews da Vercel; troque `SEU-TIME` pelo slug do time/conta)
  - `http://localhost:3000/**` (desenvolvimento)

### 3.2 Provedores e segurança (Authentication → Providers / Policies)

- **Email:** habilitado, com **Confirm email** ligado.
- **Senha mínima:** 8 caracteres, exigir letras e dígitos (mesma regra das telas `/cadastro` e `/redefinir-senha`).
- **Leaked password protection** (plano Pro): ligar.
- **Rate limits:** manter os padrões. Para produção, configure um **SMTP próprio** (Authentication → Emails → SMTP
  Settings; ex.: Resend, Amazon SES, Brevo) com remetente `nao-responda@thierryfinancas.com.br` — o SMTP padrão do
  Supabase envia poucos e-mails por hora e só serve para teste.
- (Recomendado, roadmap) **MFA/TOTP**: habilitar quando a tela de 2FA for implementada.

### 3.3 Templates de e-mail em português (Authentication → Emails → Templates)

Os links apontam para `/auth/confirm` do app, que valida o token no servidor (funciona mesmo se o e-mail for aberto
em outro dispositivo).

**Confirm signup** — Assunto: `Confirme seu cadastro no No Centavo`

```html
<h2>Falta pouco!</h2>
<p>Olá! Confirme seu e-mail para ativar sua conta no <strong>No Centavo</strong>.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/">Confirmar meu e-mail</a></p>
<p>Se você não criou uma conta, ignore este e-mail.</p>
<p>— No Centavo, por Thierry Finanças</p>
```

**Magic Link** — Assunto: `Seu link de acesso ao No Centavo`

```html
<h2>Entrar no No Centavo</h2>
<p>Use o botão abaixo para entrar. O link vale por 1 hora e funciona uma única vez.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/">Entrar agora</a></p>
<p>Se não foi você quem pediu, ignore este e-mail: sua conta continua segura.</p>
```

**Reset Password** — Assunto: `Redefina sua senha do No Centavo`

```html
<h2>Redefinição de senha</h2>
<p>Recebemos um pedido para criar uma nova senha para a sua conta.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/redefinir-senha">Criar nova senha</a></p>
<p>O link vale por 1 hora. Se não foi você, ignore este e-mail e sua senha continua a mesma.</p>
```

**Change Email Address** — Assunto: `Confirme seu novo e-mail no No Centavo`

```html
<h2>Confirmar novo e-mail</h2>
<p>Confirme a troca do e-mail da sua conta de {{ .Email }} para {{ .NewEmail }}.</p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email_change&next=/configuracoes">Confirmar troca</a></p>
```

> Sem os templates acima o app também funciona (o padrão do Supabase usa `?code=` e o `/auth/confirm` aceita),
> mas os e-mails chegam em inglês e o link só funciona no mesmo navegador em que o pedido foi feito.

## 4. Pegar as chaves

**Project Settings → API** (ou **Data API / API Keys**, conforme a versão do painel):

| Valor no painel | Variável do app | Onde usar |
|---|---|---|
| Project URL (`https://xxxx.supabase.co`) | `NEXT_PUBLIC_SUPABASE_URL` | Vercel e `.env.local` |
| `anon` / publishable key | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel e `.env.local` |
| `service_role` / secret key | — | **Não usar no app.** Nunca em variável `NEXT_PUBLIC_*`, nunca no Git. |

A anon key é pública por definição (vai para o navegador); quem protege os dados é o RLS.

**Teste local (opcional):** copie `.env.example` para `.env.local`, preencha as duas variáveis e rode `npm run dev`.
`.env.local` está no `.gitignore`.

## 5. Variáveis na Vercel

1. <https://vercel.com> → **Add New → Project** → importe o repositório `appfinancas` (framework: Next.js, sem ajustes).
2. **Settings → Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL` = Project URL — marque **Production** (e Preview, se quiser previews na nuvem).
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = anon key — mesmos ambientes.
   - Dica: aponte **Preview** para o projeto `no-centavo-staging` e **Production** para `no-centavo`.
3. **Deployments → Redeploy** (as variáveis `NEXT_PUBLIC_*` entram no build; mudar a variável exige novo deploy).
4. **Settings → Domains**: adicione o domínio (ex.: `app.thierryfinancas.com.br`) e atualize a **Site URL** do passo 3.1.

## 6. Tornar o Thierry consultor

1. Abra o app publicado → **Criar conta** com o seu e-mail → confirme pelo e-mail.
2. No Supabase, **SQL Editor**:

   ```sql
   update public.usuario set papel = 'consultor' where email = 'seu-email@exemplo.com';
   ```

   (Só o SQL Editor/service role muda o papel; a API bloqueia — gatilho `proteger_campos_usuario`.)
3. Saia e entre de novo: aparece **Modo consultor** no menu.
4. Teste com uma conta de cliente (outro e-mail): **Meu consultor** → convidar pelo seu e-mail → no seu login,
   **Modo consultor** → **Aceitar** → abrir o cliente → no login do cliente, ver o acesso no **Registro de acessos**
   e testar **Revogar**.

## 7. Checklist de deploy

- [ ] Projeto Supabase em **São Paulo (sa-east-1)**; plano Pro antes de clientes reais (backups + PITR).
- [ ] `schema.sql` e `seed.sql` aplicados sem erro; `categoria` com 94 linhas; RLS ligado em todas as tabelas.
- [ ] `npm test`, `npx tsc --noEmit`, `npm run build` e `npm run test:rls` passando no commit publicado.
- [ ] Auth: Site URL e Redirect URLs corretas; confirmação de e-mail ligada; senha mínima 8; templates em português.
- [ ] SMTP próprio configurado e e-mails chegando (cadastro, link mágico, recuperação) — testar com Gmail e Outlook.
- [ ] Vercel: `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` em Production; redeploy feito.
- [ ] Nenhuma `service_role` em variáveis da Vercel nem no repositório (`git grep -n service_role` só acha docs/SQL).
- [ ] Fluxo ponta a ponta em produção: cadastro → confirmação → login com senha → link mágico → recuperar senha → sair.
- [ ] Rotas do app redirecionam para `/entrar` sem login; `/termos` e `/privacidade` abrem sem login.
- [ ] Migração: num navegador com dados do modo local, entrar → "Enviar meus dados deste navegador para a nuvem" →
      conferir lançamentos; enviar de novo não duplica.
- [ ] Modo consultor: papel definido por SQL; convite → aceite → painel somente leitura → log → revogação corta o acesso.
- [ ] Termos de uso e Política de privacidade revisados por advogado (hoje são rascunho) e versão atualizada em
      `lib/auth/validacao.ts` (`VERSAO_TERMOS`).
- [ ] LGPD: DPA com Supabase e Vercel assinados; RIPD; canal do encarregado (DPO) na política de privacidade.
- [ ] Monitoramento: alertas de uso do Supabase (Settings → Usage) e logs de Auth revisados na primeira semana.

## 8. Problemas comuns

| Sintoma | Causa provável |
|---|---|
| Continua aparecendo "Dados só neste navegador" | Variáveis ausentes no build: confira os nomes `NEXT_PUBLIC_*` e faça **Redeploy**. |
| Link do e-mail abre `/entrar?erro=link` | Link expirado/usado, ou template apontando para outro domínio; confira Site URL e Redirect URLs. |
| "Não encontramos um consultor cadastrado com esse e-mail" | O consultor ainda não criou conta ou não recebeu `papel = 'consultor'` (passo 6). |
| Erro de chave estrangeira em `categoria_id` | `seed.sql` não foi aplicado. |
| E-mails não chegam | SMTP padrão do Supabase (limite baixo) — configure SMTP próprio. |
