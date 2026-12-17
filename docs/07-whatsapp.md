# 07 · Lançar gastos pelo WhatsApp

O cliente manda "mercado 45,90" para o número do No Centavo e o gasto entra no app, já com categoria.
Usa a API oficial da Meta (WhatsApp Cloud API). Código: `lib/whatsapp/` e `app/api/whatsapp/route.ts`.
Banco: `supabase/whatsapp.sql` (tabela `whatsapp_vinculo` e funções `whatsapp_*`).

## Como o cliente usa
1. No app: **Conta > Lançar pelo WhatsApp > Gerar código** (vale 15 minutos).
2. No WhatsApp, manda `VINCULAR 123456` para o número do No Centavo.
3. Depois é só mandar os gastos:
   - `mercado 45,90` · `uber 23 ontem` · `almoço 32 dia 15` · `luz 230 10/12`
   - `geladeira 1200 em 10x` (total) · `tênis 10x de 59,90` (valor da parcela)
   - `aluguel 1800 fixo` (repete 12 meses)
   - `farmácia 37 no cartão` / `no cartão nubank` (usa a conta com esse nome)
   - `recebi 3500 salário` · `+200 freela` (entradas)
   - Várias linhas = vários lançamentos.
   - `RESUMO` (mês atual), `DESFAZER` (apaga o último), `AJUDA`.

## Segurança
- O webhook confere a assinatura `X-Hub-Signature-256` com o App Secret da Meta.
- O webhook **não** usa a service_role. Chama só as funções `whatsapp_*` com a chave pública e o
  segredo `WA_WEBHOOK_SEGREDO`, que precisa ser igual ao valor em `privado.config` (`wa_segredo`).
  Cada função só mexe nos dados do dono do número vinculado.
- Reenvio do mesmo webhook pela Meta não duplica (chave `wa|<id da mensagem>|…`).

## Variáveis na Vercel
| Variável | De onde vem |
| --- | --- |
| `WA_WEBHOOK_SEGREDO` | gerado por nós; igual ao `privado.config.wa_segredo` (já configurado) |
| `WHATSAPP_VERIFY_TOKEN` | gerado por nós; colar no painel da Meta ao configurar o webhook (já configurado) |
| `WHATSAPP_TOKEN` | Meta: token de acesso (temporário de 24 h para teste; depois token de usuário do sistema) |
| `WHATSAPP_PHONE_NUMBER_ID` | Meta: WhatsApp > Configuração da API > "Identificação do número de telefone" |
| `WHATSAPP_APP_SECRET` | Meta: Configurações do app > Básico > "Chave secreta do aplicativo" |
| `NEXT_PUBLIC_WHATSAPP_NUMERO` | número do No Centavo só com dígitos (ex.: 15551234567 no número de teste) |

Depois de mudar variáveis, é preciso publicar de novo (novo deploy).

## Passo a passo na Meta (teste)
1. Entrar em developers.facebook.com com o Facebook e criar uma conta de desenvolvedor.
2. **Meus apps > Criar app** > caso de uso "Conectar-se com clientes pelo WhatsApp" > ligar ao portfólio empresarial (cria um se não tiver).
3. No app: **WhatsApp > Configuração da API**.
   - A Meta dá um **número de teste** grátis.
   - Em "Para", adicionar o seu celular e confirmar com o código que chega no WhatsApp (até 5 números no teste).
   - Copiar o **token de acesso temporário** e a **identificação do número de telefone**.
4. **Configurações do app > Básico**: copiar a **chave secreta do aplicativo** (App Secret).
5. **WhatsApp > Configuração > Webhook**:
   - URL de retorno: `https://nocentavo.vercel.app/api/whatsapp`
   - Token de verificação: o valor de `WHATSAPP_VERIFY_TOKEN`
   - Verificar e salvar. Em "Campos do webhook", assinar **messages**.
6. Colocar `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET` e `NEXT_PUBLIC_WHATSAPP_NUMERO` na Vercel e publicar de novo.
7. Testar: no app, gerar o código; mandar `VINCULAR` + código do seu WhatsApp para o número de teste.

## Para produção (clientes)
- Número próprio (chip novo, sem WhatsApp instalado), nome de exibição aprovado e verificação da empresa (CNPJ).
- Token permanente: Configurações do negócio > Usuários do sistema > gerar token com
  `whatsapp_business_messaging` e `whatsapp_business_management`.
- Custo: mensagens de resposta dentro da janela de 24 h após o cliente escrever são cobradas por mensagem
  desde 01/10/2026 (valores na tabela de preços da Meta para o Brasil).
