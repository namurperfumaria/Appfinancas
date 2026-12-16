"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Account, Settings, Transaction, UserRule } from "@/lib/domain/types";
import { getRepositories } from "@/lib/repositories";

const CHANGED = "appfinancas:changed";
const MONTH_KEY = "appfinancas:month";

/** Notifica todas as telas de que os dados locais mudaram. */
export function notifyDataChanged() {
  window.dispatchEvent(new Event(CHANGED));
}

export interface FinanceData {
  loading: boolean;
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

/** Carrega os dados do repositório local e mantém o mês selecionado entre telas. */
export function useFinanceData(): FinanceData {
  const [loading, setLoading] = useState(true);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [rules, setRules] = useState<UserRule[]>([]);
  const [settings, setSettings] = useState<Settings>({});
  const [month, setMonthState] = useState<string>("");

  const reload = useCallback(async () => {
    const repos = getRepositories();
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
    setLoading(false);
  }, []);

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

  const months = useMemo(
    () => [...new Set(transactions.map((t) => t.date.slice(0, 7)))].sort(),
    [transactions],
  );

  // mês padrão: o salvo, senão o mais recente com dados, senão o atual
  useEffect(() => {
    if (loading) return;
    const saved = localStorage.getItem(MONTH_KEY);
    if (saved && (months.includes(saved) || months.length === 0)) setMonthState(saved);
    else setMonthState(months[months.length - 1] ?? currentMonth());
  }, [loading, months]);

  const setMonth = useCallback((m: string) => {
    localStorage.setItem(MONTH_KEY, m);
    setMonthState(m);
  }, []);

  return { loading, transactions, accounts, rules, settings, months, month: month || currentMonth(), setMonth, reload };
}
