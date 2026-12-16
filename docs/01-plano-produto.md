# 01 — Plano de Produto: App de Controle de Gastos

> Moeda: BRL (R$, 2 casas, vírgula decimal). Fuso: America/Sao_Paulo. Competência mensal = mês civil (configurável para "mês do salário", ex.: dia 5 a dia 4).
> Arquivo de apoio: `docs/categorias.json` (taxonomia + regras de categorização consumidas pelo código).

## 1. Personas

| Persona | Perfil | Dor principal | O que precisa ver no app | Sucesso |
|---|---|---|---|---|
| **Carla, cliente da consultoria** (38, CLT ou PJ, renda R$ 12–25 mil, 2–3 bancos + 2 cartões) | Contratou o Thierry para "parar de não saber para onde vai o dinheiro" | Dinheiro espalhado em vários bancos; não registra nada à mão; esquece assinaturas | Extratos consolidados, plano mensal acordado com o consultor, metas e alertas | Taxa de poupança ≥ 15% em 3 meses; reserva de 6 meses em 12 |
| **Lucas, jovem iniciante** (24, primeiro emprego, R$ 3,5–6 mil, Nubank/Inter, muito PIX e iFood) | Segue o Instagram, quer começar a investir | Fim do mês sem sobra; "gastos formiga" (delivery, Uber, apps) | 50/30/20 visual, quanto pode gastar por dia, quanto sobra para investir | Primeiro aporte mensal recorrente; reserva de 3 meses |
| **Família Souza** (casal + 2 filhos, renda somada R$ 15–30 mil, escola, plano de saúde, financiamento) | Um cônjuge cuida das contas, o outro gasta no cartão | Contas fixas altas, dívida (cartão/financiamento), falta de visão conjunta | Visão por membro, contas a vencer (cronograma), comprometimento com dívida | Dívida/renda < 30%; zero juros de rotativo |
| **Consultor (Thierry)** — persona operacional | Atende N clientes | Hoje recebe planilhas desorganizadas | Painel multi-cliente, relatório pronto, notas, comparação plano x real | Reunião de 45 min com relatório gerado em 1 clique |

## 2. Taxonomia de categorias

Dois níveis (`categoria.subcategoria`), tipo (`receita`, `despesa`, `transferencia`, `investimento`) e grupo 50/30/20 (`necessidades`, `desejos`, `poupanca`, `neutro`). Transferências entre contas próprias e pagamento de fatura de cartão são **neutras** (não contam como despesa, para não duplicar).

**Receitas:** salário, pró-labore, distribuição de lucros, 13º/férias, freelance/serviços, rendimentos (juros, dividendos, JCP, FII), aluguel recebido, reembolsos, PIX recebido (a classificar), restituição IR, outras.
**Despesas:**
- **Moradia** — aluguel, condomínio, financiamento imobiliário, IPTU, energia, água, gás, internet/TV, manutenção, diarista.
- **Alimentação** — supermercado, padaria/hortifruti, restaurante, delivery, lanches/café.
- **Transporte** — combustível, apps (Uber/99), transporte público, estacionamento, pedágio/tag, manutenção, IPVA/licenciamento, seguro auto, financiamento veículo.
- **Saúde** — plano de saúde, farmácia, consultas, exames, odontologia, academia/bem-estar, terapia.
- **Educação** — escola, faculdade, cursos/idiomas, livros/material.
- **Lazer** — viagens/hospedagem, passagens, cinema/eventos, bares, hobbies, jogos.
- **Assinaturas** — streaming vídeo, música, software/nuvem, clubes, telefonia móvel.
- **Compras** — vestuário, eletrônicos, casa/decoração, marketplaces, presentes.
- **Cuidados pessoais** — salão/barbearia, cosméticos.
- **Pets** — ração/petshop, veterinário.
- **Filhos** — mesada, atividades, babá.
- **Impostos e taxas** — IR/DARF, INSS/DAS (MEI), IOF, tarifas bancárias, multas.
- **Dívidas** — juros/encargos, rotativo, empréstimo pessoal, consignado.
- **Seguros** — vida, residencial.
- **Doações**.
**Investimentos (saídas para patrimônio, grupo poupança):** Tesouro Direto, corretora, CDB/LCI/LCA, previdência, cripto, consórcio.
**Transferências (neutro):** entre contas próprias, pagamento de fatura, PIX enviado/recebido não identificado, saque.

### Regras de categorização (pipeline)

1. **Normalização** da descrição: maiúsculas, sem acentos, remove datas/horários (`12/03`, `14:22`), códigos (`*A1B2`), cidade/UF no fim (`SAO PAULO BR`), prefixos de adquirente (`PAG*`, `PAGSEGURO*`, `MP*`, `MERCADOPAGO*`, `STONE*`, `SUMUP*`, `CIELO*`, `EC*`, `PICPAY*`) — o que vem depois do prefixo é o lojista real.
2. **Regra do usuário/consultor** (aprendida de correções; prioridade máxima; "sempre que aparecer X, categorize como Y").
3. **Regras globais** do `categorias.json` (`comeca` antes de `contem`; padrão mais longo vence: `UBER *EATS` > `UBER`).
4. **MCC** (quando disponível via cartão/Open Finance): 5411 supermercado, 5812/5814 restaurante/fast food, 5912 farmácia, 5541/5542 combustível, 4121 táxi/app, 4814 telecom, 4900 utilidades, 8211/8220 educação, 8062/8011 saúde, 7832 cinema, 4511 aéreas, 7011 hotéis, 5311 lojas de departamento, 9311 impostos.
5. **Heurísticas**: valor redondo + "PIX ENVIADO" para mesmo CPF do titular → transferência própria; crédito com "SALARIO", "PROVENTOS" ou CNPJ empregador recorrente → salário; débito mensal com mesmo valor ±5% e mesmo estabelecimento → recorrente.
6. **Fallback**: "A classificar" + sugestão por similaridade (v2: modelo ML/LLM com confiança; abaixo de 0,8 pede confirmação).

**Exemplos reais de descrição → resultado**

| Descrição no extrato | Estabelecimento | Categoria |
|---|---|---|
| `PIX ENVIADO JOAO DA SILVA` | João da Silva | transferencias.pix_enviado (pergunta ao usuário; aprende) |
| `PIX RECEBIDO EMPRESA XYZ LTDA` | Empresa XYZ | receitas.pix_recebido |
| `IFOOD *IFOOD` / `IFD*BURGER KING` | iFood | alimentacao.delivery |
| `UBER *TRIP HELP.UBER.COM` | Uber | transporte.apps |
| `UBER *EATS` | Uber Eats | alimentacao.delivery |
| `PAG*PADARIAPAOQUENTE` | Padaria Pão Quente | alimentacao.padaria (via prefixo + palavra-chave) |
| `DROGASIL 1234 SAO PAULO` / `RAIA` | Droga Raia/Drogasil | saude.farmacia |
| `NETFLIX.COM` | Netflix | assinaturas.streaming_video |
| `ENEL DISTRIBUICAO SP` | Enel | moradia.energia |
| `SABESP` | Sabesp | moradia.agua |
| `PAGTO SALARIO` / `CRED SALARIO` | Empregador | receitas.salario |
| `IOF COMPRA EXTERIOR` | Banco | impostos.iof |
| `TAR PACOTE SERVICOS` / `CESTA` | Banco | impostos.tarifas_bancarias |
| `PGTO DARF` / `DAS SIMPLES` | Receita Federal | impostos.ir / impostos.das |
| `TESOURO DIRETO` / `APLICACAO CDB` | Tesouro/Banco | investimentos.* |
| `PAGAMENTO FATURA CARTAO` | Banco | transferencias.fatura (neutro) |

## 3. Métricas e fórmulas (todas por competência mensal)

- **Receita líquida (R)** = Σ receitas, excluindo transferências próprias e resgates de investimento.
- **Despesas (D)** = Σ despesas, excluindo pagamento de fatura (as compras do cartão já entram pela fatura/lançamento), transferências próprias e aportes.
- **Fluxo de caixa mensal** = R − D. **Sobra disponível para investir** = R − D − aportes já feitos.
- **Taxa de poupança** = (R − D) / R × 100. Faixas: < 0% vermelho; 0–10% atenção; 10–20% bom; > 20% ótimo.
- **50/30/20** = Σ despesas por grupo / R. Meta: necessidades ≤ 50%, desejos ≤ 30%, poupança (aportes + sobra) ≥ 20%. Metas ajustáveis pelo consultor (ex.: 60/20/20 para família).
- **Custo de vida mensal (CV)** = média das despesas dos últimos 3–6 meses (exclui gastos não recorrentes marcados como extraordinários).
- **Reserva de emergência (meses cobertos)** = saldo em ativos líquidos marcados como reserva / CV. Meta: 3 meses (estável/CLT jovem), 6 (CLT com dependentes), 12 (autônomo/PJ/empresário).
- **Comprometimento com dívida** = Σ parcelas mensais de dívidas (empréstimos, financiamentos, rotativo, parcelados) / R × 100. Saudável ≤ 30%; alerta 30–40%; crítico > 40% (financiamento imobiliário isolado ≤ 30%).
- **Comprometimento com fixos** = Σ despesas recorrentes / R.
- **Projeção do mês** = D realizado até hoje + Σ recorrentes previstas ainda não ocorridas + (média diária de variáveis × dias restantes).
- **Gasto diário disponível** = (R prevista − fixos previstos − meta de poupança − variáveis já gastas) / dias restantes.
- **Variação vs. média** por categoria = (mês atual / média 3 meses) − 1; dispara insight se > +25% e > R$ 100.

## 4. Diferenciais acima do mercado

Mobills/Organizze exigem lançamento manual ou dependem de sincronização instável; apps de banco só veem o próprio banco; Olivia descontinuou o B2C. Nossa aposta:

1. **Importação sem atrito e multi-banco**: OFX, CSV e PDF dos principais bancos (Itaú, Bradesco, BB, Caixa, Santander, Nubank, Inter, C6, BTG), com deduplicação (data + valor + descrição normalizada) e detecção de fatura x conta.
2. **Categorização > 90% automática** com aprendizado por usuário e por carteira do consultor (regra criada pelo Thierry beneficia todos os clientes).
3. **Insights automáticos em linguagem simples**: "Delivery subiu 42% (R$ 380) vs. sua média", "Você tem R$ 1.150 de sobra prevista: dá para completar 1 mês de reserva".
4. **Radar de assinaturas**: detecta recorrências, aumento de preço, cobranças duplicadas e assinaturas sem uso aparente; total anual ("você gasta R$ 2.940/ano em streaming").
5. **Cronograma mensal (calendário de caixa)**: contas a vencer, salário previsto, saldo projetado dia a dia, aviso de saldo negativo antes de acontecer.
6. **Projeção do mês e gasto diário disponível** desde o dia 1.
7. **Ponte para investir a sobra**: no fechamento, sugere destino conforme prioridade (reserva → dívidas caras → metas → investimento), com conteúdo educativo (sem recomendação individual de ativo no app; isso é papel do consultor).
8. **Modo consultor**: painel multi-cliente, semáforo de saúde financeira, plano x real, notas e tarefas, **relatório mensal em PDF com a marca do consultor**.
9. **Metas com prazo** (reserva, viagem, quitação), com aporte mensal necessário = (valor-alvo − saldo) / meses restantes.

## 5. Escopo e modelo de negócio

### MVP (v1, ~10–12 semanas)
- Cadastro/login (e-mail + senha, 2FA opcional), consentimento LGPD.
- Contas (corrente, cartão, investimento/reserva) e **upload OFX e CSV** (Nubank, Inter, Itaú, Bradesco, BB, Santander, Caixa, C6); **PDF apenas Nubank e Itaú** (extrator por layout).
- Normalização, deduplicação, categorização por regras + MCC + correção do usuário com aprendizado.
- Detecção de recorrência e transferências próprias/fatura.
- Dashboard: receitas x despesas, fluxo de caixa, taxa de poupança, 50/30/20, por categoria, evolução 6 meses.
- Cronograma mensal (recorrentes previstas + realizadas) e projeção do mês.
- Metas simples (valor, prazo, aporte sugerido) e reserva de emergência.
- Radar de assinaturas (lista + total mensal/anual).
- **Modo consultor básico**: convite cliente ↔ consultor, acesso somente leitura revogável, lista de clientes com semáforo, relatório mensal PDF.
- Web responsivo (PWA). App nativo fica para v2.

### v2
- **Open Finance Brasil** via agregador regulado (Pluggy, Belvo ou Klavi) — evita certificação própria como ITP/receptora.
- PDF de mais bancos; OCR de PDFs escaneados; categorização ML/LLM com nível de confiança.
- Insights automáticos completos e notificações push; app nativo (React Native/Expo).
- Orçamento por categoria; visão familiar (múltiplos membros, contas compartilhadas).
- Consultor: plano x real, notas, tarefas, regras compartilhadas na carteira, white-label simples.

### v3
- Patrimônio consolidado (investimentos via Open Finance/B3), IR (informe de rendimentos, carnê-leão).
- Simuladores (aposentadoria, quitação de dívidas, independência financeira).
- Marketplace/parcerias (corretoras, crédito para portabilidade de dívidas), API para outros consultores.

### Modelo de negócio
- **B2C freemium**: grátis com 2 contas, 3 meses de histórico, categorização e dashboard; **Premium R$ 14,90/mês ou R$ 119/ano** (contas ilimitadas, histórico completo, insights, radar de assinaturas, projeção, Open Finance na v2).
- **B2B2C (consultor)**: plano do consultor por cliente ativo (ex.: R$ 19–29/cliente/mês, mínimo 5) ou incluído no pacote de consultoria; clientes ganham Premium. Escala para outros planejadores/CFPs (licença white-label).
- **Funil**: Instagram → app grátis → diagnóstico automático → oferta da consultoria (lead qualificado com dados reais).
- Recomendação: lançar **B2B2C primeiro** (carteira do Thierry valida o produto e gera receita), abrir B2C freemium em seguida.

## 6. LGPD — pontos obrigatórios

- **Base legal**: execução de contrato (funcionalidades contratadas) + **consentimento específico e destacado** para compartilhar dados com o consultor e para uso em marketing/ofertas. Dados financeiros não são "sensíveis" pelo art. 5º, mas exigem tratamento de alto risco: elaborar **RIPD/DPIA**.
- **Encarregado (DPO)** nomeado e contato público; política de privacidade e termos claros em português.
- **Minimização**: não guardar o arquivo bruto do extrato após processar (ou guardar criptografado por prazo curto, ex. 30 dias); mascarar números de conta/cartão; nunca coletar senha bancária (só upload ou Open Finance).
- **Direitos do titular** (art. 18) no próprio app: acesso, exportação (CSV/JSON), correção, exclusão da conta e dos dados, revogação do acesso do consultor a qualquer momento.
- **Segurança** (art. 46): TLS, criptografia em repouso (AES-256), segregação por tenant (row-level security), 2FA, logs de acesso imutáveis — inclusive **todo acesso do consultor ao dado do cliente** —, backups, testes de intrusão.
- **Operadores**: contratos/DPA com nuvem, agregador Open Finance e provedores de IA; transferência internacional só com cláusulas padrão (Res. CD/ANPD 19/2024); não enviar dados identificáveis a LLM sem anonimização e contrato de não-treinamento.
- **Incidentes**: plano de resposta e comunicação à ANPD e aos titulares em até 3 dias úteis (Res. CD/ANPD 15/2024).
- **Retenção**: prazos definidos; exclusão/anonimização após encerramento da conta.
- **Open Finance**: consentimento com finalidade, prazo (até 12 meses) e renovação, seguindo regras do BCB/agregador.
- **Papel do consultor**: definir se ele é controlador conjunto ou operador; termo de responsabilidade e confidencialidade assinado no onboarding do consultor.
- **Regulatório adjacente**: app não faz recomendação individual de investimento (CVM Res. 19/20 para consultor/analista); sugestões são educativas.

## Decisões pendentes (Thierry)

1. B2B2C primeiro ou lançamento B2C simultâneo? Preço por cliente do consultor.
2. Agregador Open Finance (Pluggy x Belvo x outro) e quando (v2).
3. Bancos prioritários para PDF no MVP (levantar os bancos da carteira atual).
4. Thierry como controlador conjunto ou operador dos dados dos clientes; quem será o DPO.
5. Competência por mês civil ou por ciclo de salário como padrão.
6. Uso de LLM na categorização (custo, privacidade) ou só regras + ML próprio.
