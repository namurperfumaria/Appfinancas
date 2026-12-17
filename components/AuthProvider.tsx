"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { getDataMode, type DataMode } from "@/lib/supabase/config";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { resetRepositories } from "@/lib/repositories";

export type Papel = "cliente" | "consultor" | "admin";

export interface AuthState {
  mode: DataMode;
  loading: boolean;
  user: { id: string; email: string } | null;
  perfil: { nome: string; papel: Papel } | null;
  refresh: () => Promise<void>;
}

const AuthCtx = createContext<AuthState>({ mode: "local", loading: false, user: null, perfil: null, refresh: async () => {} });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const mode = getDataMode();
  const [loading, setLoading] = useState(mode === "nuvem");
  const [user, setUser] = useState<AuthState["user"]>(null);
  const [perfil, setPerfil] = useState<AuthState["perfil"]>(null);

  const load = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    const { data } = await supabase.auth.getUser();
    const u = data.user;
    setUser(u ? { id: u.id, email: u.email ?? "" } : null);
    if (u) {
      const { data: row } = await supabase.from("usuario").select("nome,papel").eq("id", u.id).maybeSingle();
      setPerfil(row ? { nome: row.nome as string, papel: row.papel as Papel } : { nome: u.email ?? "", papel: "cliente" });
    } else setPerfil(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    void load();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" || event === "SIGNED_IN" || event === "USER_UPDATED") {
        resetRepositories();
        window.dispatchEvent(new Event("appfinancas:changed"));
        void load();
      }
    });
    return () => data.subscription.unsubscribe();
  }, [load]);

  return <AuthCtx.Provider value={{ mode, loading, user, perfil, refresh: load }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
