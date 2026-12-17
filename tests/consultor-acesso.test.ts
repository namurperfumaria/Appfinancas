import { describe, expect, it } from "vitest";
import { carregarCarteira } from "@/lib/consultor/carteira";
import { convidarConsultor, meuLogAcesso, traduzirErro } from "@/lib/consultor/acesso";
import { FakeSupabase } from "./fakeSupabase";

const CLIENTE = "11111111-1111-4111-8111-111111111111";
const CONTA = "aaaaaaaa-0000-4000-8000-000000000001";

describe("carteira do consultor (modo nuvem, cliente simulado)", () => {
  it("separa pendentes, calcula o semáforo dos ativos e registra o acesso", async () => {
    const db = new FakeSupabase();
    const registros: unknown[] = [];
    db.rpcHandlers.meus_clientes = () => [
      { id: "a1", cliente_id: CLIENTE, nome: "Ana", email: "ana@x.dev", status: "ativo", convidado_em: "2026-12-01", aceito_em: "2026-12-02" },
      { id: "a2", cliente_id: "22222222-2222-4222-8222-222222222222", nome: "Bia", email: "bia@x.dev", status: "pendente", convidado_em: "2026-12-03", aceito_em: null },
    ];
    db.rpcHandlers.registrar_acesso = (args) => {
      registros.push(args);
      return null;
    };
    db.tables.usuario.push({ id: CLIENTE, nome: "Ana", saldo_reserva: 1000, meta_reserva_meses: 6 });
    db.tables.conta.push({ id: CONTA, usuario_id: CLIENTE, nome: "Conta", tipo: "corrente", eh_reserva: false });
    const base = { usuario_id: CLIENTE, conta_id: CONTA, descricao_normalizada: "X", origem_categoria: "regra", estabelecimento_chave: "X", estabelecimento_nome: "X", recorrente: false, extraordinaria: false, criado_em: "2026-11-01" };
    db.tables.transacao.push(
      { ...base, id: "t1", data: "2026-11-05", descricao: "SALARIO", valor: 5000, categoria_id: "receitas.salario", chave_dedup: "1", fit_id: null, importacao_id: null },
      { ...base, id: "t2", data: "2026-11-06", descricao: "ALUGUEL", valor: -5200, categoria_id: "moradia.aluguel", chave_dedup: "2", fit_id: null, importacao_id: null },
    );
    const res = await carregarCarteira(db);
    expect(res.pendentes.map((p) => p.nome)).toEqual(["Bia"]);
    expect(res.clientes).toHaveLength(1);
    expect(res.clientes[0].resumo?.semaforo.cor).toBe("vermelho");
    expect(registros).toEqual([{ titular: CLIENTE, acao: "leitura_resumo", detalhe: null }]);

    // registrar uma vez por sessão: a segunda carga não registra
    const once = new Set<string>();
    await carregarCarteira(db, { registrar: (id) => !once.has(id) && !!once.add(id) });
    await carregarCarteira(db, { registrar: (id) => !once.has(id) && !!once.add(id) });
    expect(registros).toHaveLength(2);
  });

  it("acesso revogado no meio do caminho vira erro do cliente, sem derrubar a carteira", async () => {
    const db = new FakeSupabase();
    db.rpcHandlers.meus_clientes = () => [{ id: "a1", cliente_id: CLIENTE, nome: "Ana", email: "", status: "ativo", convidado_em: "", aceito_em: "" }];
    db.rpcHandlers.registrar_acesso = () => {
      throw new Error("acesso negado");
    };
    const res = await carregarCarteira(db);
    expect(res.clientes[0].resumo).toBeNull();
    expect(res.clientes[0].erro).toMatch(/não autorizado/);
  });

  it("convite normaliza o e-mail e traduz erros do banco", async () => {
    const db = new FakeSupabase();
    let recebido: unknown;
    db.rpcHandlers.convidar_consultor = (args) => {
      recebido = args;
      throw new Error("consultor_nao_encontrado");
    };
    await expect(convidarConsultor(db, "  Thierry@Exemplo.com ")).rejects.toThrow(/Não encontramos um consultor/);
    expect(recebido).toEqual({ email_consultor: "thierry@exemplo.com" });
    expect(traduzirErro("convite_proprio")).toMatch(/a si mesmo/);
    db.rpcHandlers.meu_log_acesso = () => [{ id: "7", criado_em: "2026-12-10T10:00:00Z", acao: "abertura_painel", ator_nome: "Thierry", ator_email: "t@x" }];
    expect(await meuLogAcesso(db)).toEqual([{ id: 7, criadoEm: "2026-12-10T10:00:00Z", acao: "abertura_painel", atorNome: "Thierry", atorEmail: "t@x" }]);
  });
});
