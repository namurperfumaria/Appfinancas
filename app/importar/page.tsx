import { redirect } from "next/navigation";

/** A importação de arquivos saiu do app (17/12/2026): os lançamentos agora são manuais. */
export default function ImportarPage() {
  redirect("/lancar");
}
