"use client";

import { useCallback, useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

export interface AtalhoEstado {
  criado_em: string;
  usado_em: string | null;
}

/** Estado da chave do atalho do iPhone do usuário logado (gerar, copiar, desligar). */
export function useAtalho(userId: string | undefined) {
  const db = getSupabaseBrowserClient();
  /** undefined = carregando; null = sem chave ativa. */
  const [estado, setEstado] = useState<AtalhoEstado | null | undefined>(undefined);
  const [chave, setChave] = useState<string | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!db || !userId) return setEstado(null);
    const { data } = await db.from("atalho_chave").select("criado_em,usado_em,chave_hash").eq("usuario_id", userId).maybeSingle();
    const e = data as (AtalhoEstado & { chave_hash: string }) | null;
    setEstado(e && !e.chave_hash.startsWith("revogada-") ? { criado_em: e.criado_em, usado_em: e.usado_em } : null);
  }, [db, userId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const copiar = useCallback(async (valor: string, nome: string) => {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(nome);
      setTimeout(() => setCopiado((c) => (c === nome ? null : c)), 2500);
    } catch {
      setErro("Não consegui copiar. Toque e segure no texto para copiar.");
    }
  }, []);

  const gerar = useCallback(async () => {
    if (!db) return;
    if (estado && !confirm("Gerar uma chave nova? A chave antiga para de funcionar e você precisa trocar no atalho.")) return;
    setBusy(true);
    setErro(null);
    const { data, error } = await db.rpc("atalho_gerar_chave");
    setBusy(false);
    if (error) return setErro("Não foi possível gerar a chave agora. Tente de novo.");
    const nova = String(data);
    setChave(nova);
    await copiar(nova, "chave");
    await carregar();
  }, [db, estado, copiar, carregar]);

  const revogar = useCallback(async () => {
    if (!db || !confirm("Desligar o atalho? Ele para de lançar até você gerar uma chave nova.")) return;
    setBusy(true);
    await db.rpc("atalho_revogar_chave");
    setBusy(false);
    setChave(null);
    await carregar();
  }, [db, carregar]);

  return { estado, chave, copiado, busy, erro, gerar, revogar, copiar, recarregar: carregar };
}

export const dataHoraBR = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(iso));

export const ATALHO_URL = "https://nocentavo.vercel.app/api/atalho";
