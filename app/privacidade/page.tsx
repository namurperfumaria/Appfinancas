import type { Metadata } from "next";
import Link from "next/link";
import { DraftBanner, Fill, LegalNav } from "@/components/LegalDraft";

export const metadata: Metadata = {
  title: "Política de privacidade (rascunho)",
  robots: { index: false, follow: false },
};

export default function PrivacyPage() {
  return (
    <article className="legal">
      <div className="eyebrow">Documento legal · versão preliminar</div>
      <h1 style={{ margin: "4px 0 16px" }}>Política de Privacidade do No Centavo</h1>
      <DraftBanner />
      <p className="sub">Última atualização: <Fill>data da publicação</Fill></p>

      <p>
        Esta política explica como o No Centavo trata dados pessoais, de acordo com a Lei Geral de Proteção de Dados Pessoais
        (LGPD — Lei nº 13.709/2018). Controlador: <Fill>razão social</Fill>, CNPJ <Fill>CNPJ</Fill>, <Fill>endereço</Fill>.
      </p>

      <h2>1. O que o app faz com seus dados</h2>
      <p>
        O app lê os extratos que você envia, organiza os lançamentos em categorias, calcula indicadores e metas e, se você
        autorizar, permite que o seu consultor acompanhe esses dados. Não pedimos a senha do seu banco.
      </p>
      <p className="sub">
        Versão atual (MVP): todos os dados ficam apenas no navegador do seu dispositivo (armazenamento local) e não são
        enviados aos nossos servidores. O arquivo do extrato é lido no próprio navegador e não é guardado.
      </p>

      <h2>2. Dados que coletamos</h2>
      <ul>
        <li><strong>Extratos e faturas</strong> que você envia: data, descrição, valor, identificador da transação e saldo informado no arquivo. Descrições podem conter nomes de pessoas e estabelecimentos (por exemplo, PIX enviados e recebidos);</li>
        <li><strong>Dados que você informa</strong>: nome do titular (para reconhecer transferências para você mesmo), contas, saldo da reserva, metas, correções de categoria e regras criadas;</li>
        <li><strong>Dados de cadastro</strong> (quando houver conta): nome, e-mail e dados de autenticação;</li>
        <li><strong>Dados de cobrança</strong> (planos pagos): plano, status de pagamento e identificadores do intermediador; não armazenamos o número completo do cartão;</li>
        <li><strong>Registros técnicos e de acesso</strong>: data, hora e IP de acesso, guardados conforme o Marco Civil da Internet (Lei nº 12.965/2014, art. 15), e o registro de todo acesso do consultor aos seus dados.</li>
      </ul>
      <p>Não coletamos senhas bancárias, dados de geolocalização nem dados pessoais sensíveis (art. 5º, II, da LGPD) de propósito.</p>

      <h2>3. Para que usamos e base legal (LGPD, art. 7º)</h2>
      <ul>
        <li><strong>Prestar o serviço contratado</strong> (importar, categorizar, calcular indicadores, metas e cronograma): execução de contrato (art. 7º, V);</li>
        <li><strong>Compartilhar com o seu consultor</strong>: consentimento específico e destacado (art. 7º, I), que você pode revogar a qualquer momento;</li>
        <li><strong>Comunicações de marketing e ofertas</strong>: consentimento (art. 7º, I), opcional;</li>
        <li><strong>Cobrança, emissão de nota fiscal e guarda de registros</strong>: cumprimento de obrigação legal ou regulatória (art. 7º, II);</li>
        <li><strong>Segurança, prevenção a fraudes e melhoria do serviço</strong> com dados agregados ou anonimizados: legítimo interesse (art. 7º, IX), respeitando seus direitos.</li>
      </ul>

      <h2>4. Compartilhamento</h2>
      <p>
        <strong>Consultor financeiro.</strong> Só compartilhamos seus dados com o consultor se você der consentimento
        expresso. O acesso é somente leitura, limitado aos dados financeiros do app, registrado em log e{" "}
        <strong>revogável a qualquer momento</strong> nas configurações, com efeito imediato. A revogação não afeta o que já
        foi tratado antes dela. <Fill>Definir se o consultor atua como controlador conjunto ou operador</Fill>.
      </p>
      <p>
        <strong>Prestadores de serviço (operadores)</strong>, sob contrato e apenas para operar o app: hospedagem e banco de
        dados <Fill>provedor</Fill>, intermediador de pagamento <Fill>provedor</Fill>, envio de e-mails <Fill>provedor</Fill> e,
        futuramente, agregador de Open Finance <Fill>provedor</Fill> — este último somente com consentimento próprio, com
        finalidade e prazo definidos. Se algum provedor processar dados fora do Brasil, adotaremos as garantias exigidas pela
        LGPD e pela ANPD (como cláusulas-padrão contratuais).
      </p>
      <p>
        <strong>Autoridades</strong>, quando houver obrigação legal ou ordem judicial. <strong>Não vendemos seus dados.</strong>
      </p>

      <h2>5. Retenção e exclusão</h2>
      <ul>
        <li>Arquivos de extrato: lidos e descartados após o processamento; guardamos apenas as transações extraídas;</li>
        <li>Dados da conta e transações: enquanto a conta estiver ativa. Após o encerramento, excluídos ou anonimizados em até <Fill>prazo, ex.: 30 dias</Fill>;</li>
        <li>Registros de acesso: 6 meses (Marco Civil da Internet, art. 15); dados fiscais e de cobrança: pelo prazo exigido pela legislação tributária <Fill>confirmar prazo</Fill>;</li>
        <li>Logs de acesso do consultor: <Fill>prazo</Fill>, para fins de auditoria e defesa de direitos.</li>
      </ul>
      <p>
        Você pode apagar tudo a qualquer momento. No MVP, use “Excluir todos os dados” em{" "}
        <Link href="/importar#configuracoes">Importar › Seus dados</Link>; limpar os dados do navegador também apaga as informações.
      </p>

      <h2>6. Seus direitos (LGPD, art. 18)</h2>
      <ul>
        <li>Confirmar se tratamos seus dados e acessá-los;</li>
        <li>Corrigir dados incompletos, inexatos ou desatualizados;</li>
        <li>Pedir anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desconformidade;</li>
        <li>Portabilidade: exportar seus dados em formato aberto (no app: “Exportar meus dados (JSON)”);</li>
        <li>Eliminar dados tratados com base no consentimento e ser informado sobre com quem os compartilhamos;</li>
        <li>Saber que pode não dar consentimento e quais as consequências; revogar o consentimento a qualquer momento;</li>
        <li>Pedir revisão de decisões tomadas unicamente com base em tratamento automatizado (por exemplo, a categorização automática pode ser corrigida por você a qualquer momento);</li>
        <li>Reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</li>
      </ul>
      <p>Respondemos às solicitações em até <Fill>15</Fill> dias, pelo canal do encarregado abaixo.</p>

      <h2>7. Segurança</h2>
      <p>
        Adotamos medidas técnicas e administrativas como criptografia em trânsito (TLS) e em repouso, segregação dos dados por
        usuário, autenticação em dois fatores, registros de acesso e testes de segurança. Em caso de incidente com risco ou dano
        relevante, comunicaremos a ANPD e os titulares afetados nos prazos da regulamentação.
      </p>

      <h2>8. Encarregado pelo tratamento de dados (DPO)</h2>
      <p>
        Nome: <Fill>nome do encarregado</Fill><br />
        E-mail: <Fill>e-mail do encarregado</Fill><br />
        Canal alternativo: <Fill>formulário ou endereço</Fill>
      </p>

      <h2>9. Crianças e adolescentes</h2>
      <p>O app é destinado a maiores de 18 anos e não coleta intencionalmente dados de menores.</p>

      <h2>10. Natureza educacional</h2>
      <p>
        O No Centavo é uma ferramenta educacional e não faz recomendação de investimentos nos termos da regulamentação da CVM.
        Veja os <Link href="/termos">Termos de Uso</Link>.
      </p>

      <h2>11. Alterações desta política</h2>
      <p>Avisaremos no app sobre mudanças relevantes. Quando a mudança exigir novo consentimento, pediremos antes de aplicá-la.</p>

      <LegalNav current="privacidade" />
    </article>
  );
}
