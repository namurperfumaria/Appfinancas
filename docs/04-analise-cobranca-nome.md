# 04 — Análise do MVP, cobrança e nome (17/12/2026)

## 1. Validações feitas

| Verificação | Resultado |
|---|---|
| Testes (Vitest), clone limpo | 110/110 antes; 111/111 depois das correções |
| Tipos (`tsc --noEmit`) | sem erros |
| Build de produção (`next build`) | ok, 9 rotas estáticas |
| `npm audit` (dependências de produção) | 0 vulnerabilidades |
| Teste manual do motor com 45 descrições reais de extrato | 41 certas, 4 erradas (3 corrigidas, 1 esperada) |

### Erros encontrados e corrigidos

1. **"PAGAMENTO DE FATURA" ficava "A classificar".** Só existia a regra "PAGAMENTO FATURA". Isso fazia o pagamento da fatura aparecer como despesa a revisar e, se classificado errado, contaria a mesma compra duas vezes (no cartão e na conta). Adicionadas 6 variações (PAG FATURA, PAGTO FATURA, PAGAMENTO CARTAO DE CREDITO etc.).
2. **Estorno virava receita.** "ESTORNO RENNER" entrava como "Reembolso" (receita), inflando a renda e a taxa de poupança. Agora o estorno volta para a categoria da compra (vestuário) e reduz a despesa. Estorno sem loja reconhecível continua como reembolso.
3. **"99 TAXI" não era reconhecido.** Regra adicionada.
4. **Nome do estabelecimento com a bandeira** ("Mastercard Padaria do Zé"): a bandeira do cartão agora é removida.

Sem correção (esperado): "PAG*JoseDaSilva" fica "A classificar", porque é uma pessoa recebendo pela maquininha. O usuário classifica uma vez e o app aprende.

## 2. O que faltou (MVP do plano x entregue)

| Item do plano | Situação |
|---|---|
| Importar OFX/CSV, categorizar, dedup, painel, cronograma, assinaturas | Pronto |
| Leitura de PDF (faturas e extratos) | Feito em 17/12 (leitor genérico; validar com PDFs reais) |
| Login e contas por cliente | Falta (banco Supabase já desenhado e testado) |
| Modo consultor (painel com semáforo e relatório PDF) | Falta no app (existe no protótipo) |
| Tela de metas | Falta (só reserva de emergência no painel) |
| Design system aplicado ao app | Falta: o app usa estilo provisório, o protótipo tem o visual final |
| Termos de uso e política de privacidade | Falta (obrigatório antes de abrir a clientes) |
| Cobrança e assinaturas | Falta (proposta abaixo) |
| Publicação (endereço na internet) | Falta (Vercel + Supabase, região São Paulo) |
| Testes automáticos a cada envio (CI) | Falta |

### Riscos importantes

- **Os dados hoje ficam só no navegador.** Limpar o navegador apaga tudo, e o Safari do iPhone pode apagar dados de sites não usados por 7 dias. Antes de qualquer cliente real usar, é preciso login com banco na nuvem (Supabase).
- **Recomendação de investimento.** O plano prevê "ponte para investir a sobra". Recomendar ativos específicos a clientes exige registro de consultor na CVM (Resolução CVM 19/2021). Até lá, manter o app em educação financeira e metas genéricas (ex.: "reserva em renda fixa com liquidez diária"), sem indicar produtos. Confirmar com um advogado.
- **LGPD.** Extrato bancário é dado pessoal e revela hábitos de saúde, religião etc. Antes de abrir: política de privacidade, consentimento explícito para o acesso do consultor, encarregado (DPO) nomeado, exclusão de conta funcionando (já existe no MVP local).

## 3. Como funciona a cobrança (proposta)

### Planos

| Plano | Preço | Para quem | O que inclui |
|---|---|---|---|
| Grátis | R$ 0 | Público do Instagram | 1 conta, 3 meses de histórico, upload manual |
| Premium | R$ 14,90/mês ou R$ 119/ano | Público em geral | Contas ilimitadas, histórico completo, metas, alertas, relatório |
| Consultoria | Incluso na consultoria | Clientes do Thierry | Premium + acesso do consultor + relatório mensal |

Começar só pelo plano Consultoria (B2B2C), como o plano de produto recomenda: o Thierry já cobra a consultoria, então no início **não precisa de gateway**. O cliente ganha um convite. O Premium entra quando abrir ao público do Instagram.

### Meio de pagamento

| | Asaas | Stripe |
|---|---|---|
| Cartão recorrente | 2,99% + R$ 0,49 | 3,99% + R$ 0,39 |
| Pix | R$ 1,99 fixo (R$ 0,99 nos 3 primeiros meses) | 1,19% |
| Pix Automático (débito recorrente) | Sim | Não informado |
| Nota fiscal de serviço | R$ 0,49 por nota, automática | Não |
| Mensalidade | R$ 0 | R$ 0 |

Recomendação: **Asaas**. É brasileiro, tem Pix Automático (o cliente autoriza uma vez e o débito é mensal, como débito automático) e emite a nota fiscal sozinho. No Premium mensal de R$ 14,90 o custo é cerca de R$ 0,94 no cartão (6%); no plano anual de R$ 119 é cerca de R$ 4,05 no cartão ou R$ 1,99 no Pix, por isso vale incentivar o anual.

Fontes: [preços Asaas](https://www.asaas.com/precos-e-taxas), [Pix Automático Asaas](https://docs.asaas.com/docs/pix-automatico), [preços Stripe Brasil](https://stripe.com/br/payments/pricing).

### Como fica no app

1. Cliente escolhe o plano → app cria a assinatura no Asaas → cliente paga por Pix Automático ou cartão.
2. O Asaas avisa o app (webhook) a cada pagamento ou atraso → tabela `assinatura` no Supabase com status ativo, em atraso ou cancelado.
3. Em atraso: 7 dias de carência, depois volta para o plano Grátis (os dados não são apagados).
4. Cancelamento pelo próprio app, em um clique. Arrependimento em 7 dias com reembolso (Código de Defesa do Consumidor, art. 49).
5. App vendido como site/PWA, não pela App Store, para evitar a comissão de 15% a 30% da Apple e do Google.

### Antes de cobrar

- **CNPJ.** Software e consultoria financeira normalmente não cabem no MEI. Ver com um contador o enquadramento (ME no Simples Nacional) e o CNAE.
- Termos de uso com regras de cobrança, cancelamento e reembolso.

## 4. Nome do app

Ligado ao @ "Thierry Finanças", curto e em português. Uma busca rápida nas lojas não achou app de finanças com estes nomes, mas é preciso checar no INPI (classes 9 e 36), o domínio .com.br e o @ antes de decidir.

| Nome | Ideia | Assinatura sugerida |
|---|---|---|
| **Prumo** (recomendado) | "Estar no prumo": em equilíbrio, no rumo certo | Prumo, por Thierry Finanças |
| Lastro | Base sólida, termo do mercado financeiro | Seu dinheiro com lastro |
| Fôlego | Folga no orçamento, respiro no fim do mês | Mais fôlego todo mês |
| Trilha | Caminho de mês a mês até as metas | A trilha do seu dinheiro |
| Clareza | Ver para onde o dinheiro vai | Clareza, por Thierry Finanças |

Descartado: "Sobra", porque já existe o app "Quanto Sobra".
