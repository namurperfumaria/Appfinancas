import Link from "next/link";
import { Icon } from "./Icons";

/** Exibido nas telas de login/cadastro quando a nuvem (Supabase) ainda não foi configurada. */
export function CloudNotConfigured({ action }: { action: string }) {
  return (
    <div className="card stack">
      <div className="alert">
        <Icon name="device" />
        <div>
          <strong>A nuvem ainda não foi configurada</strong>
          <p>
            Por enquanto o No Centavo funciona sem conta: tudo fica salvo apenas neste navegador. {action} estará disponível quando a sincronização
            na nuvem for ativada.
          </p>
        </div>
      </div>
      <p className="sub">
        Para não perder nada, use “Exportar meus dados (JSON)” em <Link href="/configuracoes#seus-dados">Seus dados</Link>. Quando a nuvem estiver
        ativa, ao entrar pela primeira vez você poderá enviar os dados deste navegador para a sua conta.
      </p>
      <div className="row-wrap">
        <Link href="/" className="btn btn-p">Continuar sem conta</Link>
      </div>
    </div>
  );
}
