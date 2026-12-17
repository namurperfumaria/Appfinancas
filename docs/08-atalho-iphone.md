# 08 · Lançar pelo atalho do iPhone e Siri

Alternativa grátis ao WhatsApp (decisão do Thierry em 17/12/2026: a Meta cobra cada resposta desde 10/2026).

- O cliente gera uma chave pessoal em **Conta > Atalho do iPhone e Siri** (`components/AtalhoCard.tsx`).
  A chave (`nc_` + 48 hex) aparece uma vez; o banco guarda só o SHA-256 (`public.atalho_chave`).
- O atalho faz `POST /api/atalho` com JSON `{ "chave": "nc_…", "texto": "mercado 45,90" }` e mostra
  (ou a Siri lê) a resposta em texto puro.
- O endereço reusa o leitor e as regras do WhatsApp (`lib/whatsapp/parse.ts`, `handler.ts` com
  `canal: "atalho"`) e as funções `whatsapp_*` com `tk:<sha256>` no lugar do telefone
  (`supabase/atalho.sql`). Sem service_role; precisa de `WA_WEBHOOK_SEGREDO` na Vercel.
- Entende ditado da Siri: "45 reais e 90 centavos", "45 e 90", "R$45,90".
- Comandos: "resumo", "desfazer", "ajuda".

## Montar o atalho (app Atalhos)
1. Novo atalho chamado **Lançar gasto**.
2. Ação **Pedir Entrada** (pergunta: "O que você gastou?").
3. Ação **Obter Conteúdo do URL**: `https://nocentavo.vercel.app/api/atalho`, método POST, corpo JSON,
   campos de texto `chave` (a chave) e `texto` (variável Entrada Fornecida).
4. Ação **Mostrar Resultado** com Conteúdo do URL.
5. Opcional: Compartilhar > Adicionar à Tela de Início.
