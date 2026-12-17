import type { Metadata } from "next";
import Link from "next/link";
import { DraftBanner, Fill, LegalNav } from "@/components/LegalDraft";

export const metadata: Metadata = {
  title: "Termos de uso (rascunho)",
  robots: { index: false, follow: false },
};

export default function TermsPage() {
  return (
    <article className="legal">
      <div className="eyebrow">Documento legal · versão preliminar</div>
      <h1 style={{ margin: "4px 0 16px" }}>Termos de Uso do No Centavo</h1>
      <DraftBanner />
      <p className="sub">Última atualização: <Fill>data da publicação</Fill></p>

      <h2>1. Quem somos</h2>
      <p>
        O No Centavo é um aplicativo de organização financeira pessoal oferecido por <Fill>razão social</Fill>, inscrita no CNPJ
        sob o nº <Fill>CNPJ</Fill>, com sede em <Fill>endereço</Fill> (“Thierry Finanças”, “nós”). Contato:{" "}
        <Fill>e-mail de atendimento</Fill>.
      </p>

      <h2>2. O que o app faz</h2>
      <ul>
        <li>Lê extratos bancários e faturas de cartão que você mesmo envia (OFX, CSV e, futuramente, PDF);</li>
        <li>Categoriza os lançamentos automaticamente e aprende com as correções que você faz;</li>
        <li>Mostra indicadores (receitas, despesas, taxa de poupança, 50/30/20), cronograma de contas, assinaturas e metas;</li>
        <li>Permite, se você autorizar, que o seu consultor financeiro acompanhe seus dados em modo somente leitura.</li>
      </ul>
      <p>
        O app nunca pede a senha do seu banco. Os números exibidos dependem da qualidade dos arquivos enviados e das
        categorias confirmadas por você; podem conter erros e não substituem o extrato oficial do banco.
      </p>

      <h2>3. Natureza educacional — sem recomendação de investimentos</h2>
      <p>
        O No Centavo é uma ferramenta <strong>educacional</strong> de organização financeira. Nem o app nem os conteúdos
        exibidos nele constituem recomendação, análise ou consultoria de valores mobiliários nos termos da regulamentação da
        Comissão de Valores Mobiliários (CVM), incluindo as Resoluções CVM nº 19/2021 e nº 20/2021. Os alertas e
        sugestões tratam de comportamento e prioridades (por exemplo: reserva de emergência, quitação de dívidas, metas) e
        não indicam produtos financeiros específicos. Decisões de investimento são suas; quando necessário, procure um
        profissional devidamente habilitado.
      </p>

      <h2>4. Cadastro e responsabilidades do usuário</h2>
      <ul>
        <li>Você deve ter 18 anos ou mais e fornecer informações verdadeiras;</li>
        <li>É responsável por manter suas credenciais em sigilo e por enviar apenas extratos de contas que sejam suas ou que você tenha autorização para usar;</li>
        <li>É proibido usar o app para fins ilícitos, tentar acessar dados de terceiros ou interferir no funcionamento do serviço.</li>
      </ul>
      <p className="sub">Na versão atual (MVP), não há cadastro: os dados ficam apenas no navegador do seu dispositivo.</p>

      <h2>5. Planos, cobrança e renovação</h2>
      <p>
        O app pode ser oferecido em plano gratuito, plano pago (mensal ou anual) ou incluído em um contrato de consultoria.
        Preços, limites de cada plano e meios de pagamento são informados antes da contratação: <Fill>tabela de planos e preços vigentes</Fill>.
        Planos pagos são renovados automaticamente ao fim de cada período, até que você cancele. Reajustes serão comunicados
        com antecedência mínima de <Fill>30</Fill> dias. Pagamentos são processados por <Fill>intermediador de pagamento</Fill>;
        não armazenamos dados completos de cartão.
      </p>
      <p>
        Em caso de falta de pagamento, a conta poderá voltar ao plano gratuito após <Fill>7</Fill> dias de carência, sem
        exclusão imediata dos seus dados.
      </p>

      <h2>6. Direito de arrependimento (7 dias)</h2>
      <p>
        Como a contratação é feita fora de estabelecimento comercial (pela internet), você pode desistir em até{" "}
        <strong>7 (sete) dias</strong> contados da contratação ou do primeiro pagamento, conforme o art. 49 do Código de Defesa
        do Consumidor (Lei nº 8.078/1990). Nesse caso, devolveremos integralmente os valores pagos, pelo mesmo meio de
        pagamento, em até <Fill>prazo de reembolso</Fill>.
      </p>

      <h2>7. Cancelamento</h2>
      <p>
        Você pode cancelar a qualquer momento pelo próprio app <Fill>caminho no app</Fill> ou pelo e-mail{" "}
        <Fill>e-mail de atendimento</Fill>, sem multa. Fora do prazo de arrependimento, o cancelamento interrompe as próximas
        cobranças e o acesso pago segue até o fim do período já pago. <Fill>Definir regra de reembolso proporcional do plano anual</Fill>.
      </p>

      <h2>8. Compartilhamento com o consultor</h2>
      <p>
        O acesso do consultor depende do seu consentimento específico, é somente leitura, fica registrado e pode ser revogado
        a qualquer momento nas configurações. Detalhes na <Link href="/privacidade">Política de Privacidade</Link>.
      </p>

      <h2>9. Disponibilidade e limitação de responsabilidade</h2>
      <p>
        Trabalhamos para manter o serviço disponível e seguro, mas podem ocorrer interrupções para manutenção ou por fatores
        externos. Na medida permitida pela lei, não respondemos por decisões financeiras tomadas com base nas informações do
        app, nem por erros causados por arquivos enviados com dados incorretos. Nada nestes termos limita direitos garantidos
        pelo Código de Defesa do Consumidor.
      </p>

      <h2>10. Propriedade intelectual</h2>
      <p>
        A marca No Centavo, o logotipo, o software e os conteúdos do app pertencem a <Fill>razão social</Fill>. Seus dados
        financeiros continuam sendo seus.
      </p>

      <h2>11. Alterações destes termos</h2>
      <p>
        Podemos atualizar estes termos. Mudanças relevantes serão avisadas no app ou por e-mail com antecedência razoável;
        se você não concordar, poderá cancelar sem custo.
      </p>

      <h2>12. Lei aplicável e foro</h2>
      <p>
        Aplicam-se as leis brasileiras. Fica eleito o foro do domicílio do consumidor. Antes de qualquer medida, fale com a
        gente: <Fill>canal de atendimento</Fill>. Você também pode usar a plataforma consumidor.gov.br.
      </p>

      <LegalNav current="termos" />
    </article>
  );
}
