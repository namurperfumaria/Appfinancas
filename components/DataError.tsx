import Link from "next/link";
import { Icon } from "./Icons";

/** Erro ao carregar dados (sessão expirada, acesso revogado, sem conexão). */
export function DataError({ message }: { message: string }) {
  const session = /sess[aã]o|JWT|login/i.test(message);
  return (
    <div className="alert cr" role="alert">
      <Icon name="alert" />
      <div>
        <strong>Não foi possível carregar os dados</strong>
        <p>{message}</p>
      </div>
      {session && <Link href="/entrar" className="btn btn-s btn-sm">Entrar</Link>}
    </div>
  );
}
