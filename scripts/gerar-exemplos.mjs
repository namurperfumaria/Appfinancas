// Gera extratos FICTÍCIOS para public/exemplos/ (nenhum dado real).
// Uso: npm run gerar-exemplos
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "exemplos");
mkdirSync(outDir, { recursive: true });

// PRNG determinístico (mulberry32) para saída estável
let seed = 20261216;
const rnd = () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const between = (a, b) => Math.round((a + rnd() * (b - a)) * 100) / 100;
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const pad = (n) => String(n).padStart(2, "0");

// meses: set–nov/2026 completos + dez/2026 até dia 15
const MONTHS = [
  { y: 2026, m: 9, last: 30 },
  { y: 2026, m: 10, last: 31 },
  { y: 2026, m: 11, last: 30 },
  { y: 2026, m: 12, last: 15 },
];

const itau = [];
const nubank = [];
let fit = 1000;
const uuid = () => {
  const h = () => Math.floor(rnd() * 0xffff).toString(16).padStart(4, "0");
  return `${h()}${h()}-${h()}-4${h().slice(1)}-a${h().slice(1)}-${h()}${h()}${h()}`;
};

for (const { y, m, last } of MONTHS) {
  const d = (day) => (day <= last ? `${y}-${pad(m)}-${pad(day)}` : null);
  const it = (day, desc, amount) => d(day) && itau.push({ date: d(day), desc, amount, fit: `ITAU${++fit}` });
  const nu = (day, desc, amount) => d(day) && nubank.push({ date: d(day), desc, amount, id: uuid() });

  // ---- Itaú: conta salário / contas fixas
  it(5, "CRED SALARIO ACME TECNOLOGIA LTDA", 9800);
  it(5, "PIX ENVIADO CARLA EXEMPLO", -2500);
  it(7, "VIVO FIBRA INTERNET", -119.9);
  it(8, "UNIMED SEGUROS SAUDE", -720);
  it(10, "PAG BOLETO QUINTOANDAR ALUGUEL", -2800);
  it(10, "CONDOMINIO EDIFICIO SOL", -650);
  it(12, "ENEL DISTRIBUICAO SP", -between(170, 235));
  it(15, "SABESP", -between(82, 96));
  it(20, "TESOURO DIRETO APLICACAO", -1000);
  it(25, "TAR PACOTE SERVICOS", -39.9);
  it(28, "PAGAMENTO FATURA CARTAO", -between(1500, 2100));
  it(30, "RENDIMENTO POUPANCA", between(9, 15));
  if (m === 10) it(18, "IOF COMPRA EXTERIOR", -8.2);
  if (m === 11) it(22, "PGTO DARF IRPF", -312.45);

  // ---- Nubank: dia a dia
  nu(5, "Transferência recebida pelo Pix - CARLA EXEMPLO - •••.123.456-•• - ITAÚ UNIBANCO S.A.", 2500);
  nu(3, "Compra no débito - Netflix.com", m === 12 ? -59.9 : -55.9);
  nu(6, "Compra no débito - SMARTFIT SAO PAULO BR", -119.9);
  nu(9, "Compra no débito - Spotify", -21.9);
  nu(18, "Compra no débito - APPLE.COM/BILL", -9.9);
  const deliveries = m === 11 ? 9 : 5;
  for (let i = 0; i < deliveries; i++) nu(1 + Math.floor(rnd() * 28), pick(["Compra no débito - IFOOD *IFOOD", "Compra no débito - IFD*BURGER KING", "Compra no débito - UBER *EATS"]), -between(32, 89));
  for (let i = 0; i < 5; i++) nu(1 + Math.floor(rnd() * 28), "Compra no débito - UBER *TRIP HELP.UBER.COM", -between(14, 42));
  for (let i = 0; i < 4; i++) nu(1 + Math.floor(rnd() * 28), "Compra no débito - PAG*PADARIAPAOQUENTE", -between(12, 38));
  nu(4, "Compra no débito - CARREFOUR HIPER 123", -between(380, 520));
  nu(19, "Compra no débito - CARREFOUR HIPER 123", -between(250, 410));
  nu(14, "Compra no débito - DROGASIL 1234 SAO PAULO", -between(45, 130));
  nu(16, "Compra no débito - AUTO POSTO SHELL", -between(180, 250));
  nu(21, "Transferência enviada pelo Pix - JOAO DA SILVA - •••.987.654-•• - BCO DO BRASIL", -150);
  nu(11, "Compra no débito - MP*LOJADOBAIRRO", -between(40, 90));
  if (m === 9) nu(24, "Compra no débito - RENNER 0042", -289.9);
  if (m === 10) nu(13, "Compra no débito - AMAZON MARKETPLACE", -199.9);
  if (m === 10) nu(26, "Transferência recebida pelo Pix - MARIA SOUZA - •••.321.654-•• - NU PAGAMENTOS", 120);
  if (m === 11) nu(8, "Compra no débito - CINEMARK SHOPPING", -78);
  if (m === 11) nu(23, "Compra no débito - BOOKING.COM HOTEL", -840);
}

// ---- Nubank CSV (formato da exportação de conta: Data,Valor,Identificador,Descrição)
nubank.sort((a, b) => a.date.localeCompare(b.date));
const csvLines = ["Data,Valor,Identificador,Descrição"];
for (const t of nubank) {
  const [yy, mm, dd] = t.date.split("-");
  const desc = t.desc.includes(",") ? `"${t.desc}"` : t.desc;
  csvLines.push(`${dd}/${mm}/${yy},${t.amount.toFixed(2)},${t.id},${desc}`);
}
writeFileSync(join(outDir, "nubank-conta-exemplo.csv"), csvLines.join("\n") + "\n");

// ---- Itaú OFX 1.02 (SGML, sem fechamento de tags simples)
itau.sort((a, b) => a.date.localeCompare(b.date));
const ofxDate = (iso) => iso.replace(/-/g, "") + "120000[-3:BRT]";
const balance = Math.round((5230.55 + itau.reduce((s, t) => s + t.amount, 0)) * 100) / 100;
const trns = itau
  .map(
    (t) => `<STMTTRN>
<TRNTYPE>${t.amount < 0 ? "DEBIT" : "CREDIT"}
<DTPOSTED>${ofxDate(t.date)}
<TRNAMT>${t.amount.toFixed(2)}
<FITID>${t.fit}
<CHECKNUM>${t.fit.replace(/\D/g, "")}
<MEMO>${t.desc}
</STMTTRN>`,
  )
  .join("\n");
const ofx = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

<OFX>
<SIGNONMSGSRSV1>
<SONRS>
<STATUS>
<CODE>0
<SEVERITY>INFO
</STATUS>
<DTSERVER>20261216120000[-3:BRT]
<LANGUAGE>POR
</SONRS>
</SIGNONMSGSRSV1>
<BANKMSGSRSV1>
<STMTTRNRS>
<TRNUID>1001
<STATUS>
<CODE>0
<SEVERITY>INFO
</STATUS>
<STMTRS>
<CURDEF>BRL
<BANKACCTFROM>
<BANKID>0341
<ACCTID>000099999
<ACCTTYPE>CHECKING
</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>20260901120000[-3:BRT]
<DTEND>20261215120000[-3:BRT]
${trns}
</BANKTRANLIST>
<LEDGERBAL>
<BALAMT>${balance.toFixed(2)}
<DTASOF>20261215120000[-3:BRT]
</LEDGERBAL>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>
`;
writeFileSync(join(outDir, "itau-conta-exemplo.ofx"), ofx);
console.log(`Gerados: ${nubank.length} lançamentos Nubank (CSV), ${itau.length} Itaú (OFX).`);
