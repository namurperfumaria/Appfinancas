"use client";

import { useAuth } from "./AuthProvider";

/** Onde os dados estão guardados: neste navegador (modo local) ou na conta (modo nuvem). */
export function DataLocationNote({ className = "sub" }: { className?: string }) {
  const { mode } = useAuth();
  return (
    <p className={className}>
      {mode === "nuvem"
        ? "Seus dados ficam na sua conta, protegidos por senha e acessíveis de qualquer dispositivo."
        : "Seus dados ficam apenas neste navegador."}
    </p>
  );
}
