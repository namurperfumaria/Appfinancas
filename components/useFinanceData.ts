"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Account, Settings, Transaction, UserRule } from "@/lib/domain/types";
import { useRepositoriesContext } from "./RepositoriesContext";
import { invoiceFor, isCard } from "@/lib/metrics/fatura";

const CHANGED = "appfinancas:changed";
const MONTH_KEY = "appfinancas:month";

/** Notifica todas as telas de que os dados locais mudaram. */
export function notifyDataChanged() {
  window.dispatchEvent(new Event(CHANGED));
}

export interface FinanceData {
  loading: boolean;
  /** Mensagem de erro ao carregar (ex.: sessão expirada, sem conexão com a nuvem). */
  error: string | null;
  /** true no modo consultor (dados de um cliente, somente leitura). */
  readOnly: boolean;
  transactions: Transaction[];
  accounts: Account[];
  rules: UserRule[];
  settings: Settings;
  months: string[];
  month: string;
  setMonth: (m: string) => void;
  reload: () => Promise<void>;
}

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

/** Carrega os dados do repositório do contexto (local, nuvem ou cliente do consultor) e mantém o mês entre telas. */
export function useFinanceData(): FinanceData {
  const { repos, readOnly, scope } = useRepositoriesContext();
  const monthKey = scope ? `${MONTH_KEY}:${scope}` : MONTH_KEY;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [rules, setRules] = useState<UserRule[]>([]);
  const [settings, setSettings] = useState<Settings>({});
  const [month, setMonthState] = useState<string>("");

  const reload = useCallback(async () => {
    try {
      const [t, a, r, s] = await Promise.all([
        repos.transactions.list(),
        repos.accounts.list(),
        repos.rules.list(),
        repos.settings.get(),
      ]);
      setTransactions(t);
      setAccounts(a);
      setRules(r);
      setSettings(s);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível carregar os dados.");
    } finally {
      setLoading(false);
    }
  }, [repos]);

  useEffect(() => {
    reload();
    const handler = () => void reload();
    window.addEventListener(CHANGED, handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener(CHANGED, handler);
      window.removeEventListener("storage", handler);
    };
  }, [reload]);

  // meses com lançamentos + meses em que vence fatura de cartão (compra de dezembro que vence em janeiro)
  const months = useMemo(() => {
    const cards = new Map(accounts.filter(isCard).map((a) => [a.id, a]));
    const set = new Set<string>();
    for (const t of transactions) {
      set.add(t.date.slice(0, 7));
      const c = cards.get(t.accountId);
      if (c) set.add(invoiceFor(t.date, c).month);
    }
    return [...set].sort();
  }, [transactions, accounts]);

  // mês padrão: o salvo, senão o mais recente com dados, senão o atual
  useEffect(() => {
    if (loading) return;
    const saved = localStorage.getItem(monthKey);
    if (saved && (months.includes(saved) || months.length === 0)) setMonthState(saved);
    else {
      // com gastos fixos e parcelas já lançados para os próximos meses, abre no mês atual (não no último)
      const now = currentMonth();
      const upToNow = months.filter((m) => m <= now);
      setMonthState(months.includes(now) ? now : (upToNow[upToNow.length - 1] ?? months[0] ?? now));
    }
  }, [loading, months, monthKey]);

  const setMonth = useCallback(
    (m: string) => {
      localStorage.setItem(monthKey, m);
      setMonthState(m);
    },
    [monthKey],
  );

  return { loading, error, readOnly, transactions, accounts, rules, settings, months, month: month || currentMonth(), setMonth, reload };
}
