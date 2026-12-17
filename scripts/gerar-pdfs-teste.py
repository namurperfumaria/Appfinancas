"""Gera PDFs de teste (dados fictícios) em tests/fixtures/pdf/.
Uso: python3 scripts/gerar-pdfs-teste.py  (precisa de reportlab e pypdf)."""
import os
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from pypdf import PdfReader, PdfWriter

OUT = os.path.join(os.path.dirname(__file__), "..", "tests", "fixtures", "pdf")
os.makedirs(OUT, exist_ok=True)


def doc(name, header, rows, cols):
    path = os.path.join(OUT, name)
    c = canvas.Canvas(path, pagesize=A4)
    y = 800
    for line in header:
        c.setFont("Helvetica", 10)
        c.drawString(40, y, line)
        y -= 16
    y -= 10
    for row in rows:
        if y < 60:
            c.showPage()
            y = 800
        c.setFont("Helvetica", 9)
        for (x, align), text in zip(cols, row):
            if not text:
                continue
            if align == "r":
                c.drawRightString(x, y, text)
            else:
                c.drawString(x, y, text)
        y -= 14
    c.save()
    return path


# Fatura no estilo Nubank: "12 NOV", "•••• 1234", R$ e menos unicode
doc(
    "fatura-nubank.pdf",
    ["Nu Pagamentos S.A.", "Olá, Fulano. Esta é a sua fatura de dezembro", "Data de vencimento: 15 DEZ 2026",
     "Total a pagar R$ 1.031,40", "Limite total R$ 5.000,00", "Pagamento mínimo R$ 154,71",
     "TRANSAÇÕES DE 06 NOV A 06 DEZ"],
    [
        ["05 NOV", "Pagamento em 05 NOV", "\u2212R$ 900,00"],
        ["07 NOV", "\u2022\u2022\u2022\u2022 1234  Ifood *Ifood", "R$ 45,90"],
        ["09 NOV", "\u2022\u2022\u2022\u2022 1234  Uber *Trip", "R$ 23,50"],
        ["12 NOV", "\u2022\u2022\u2022\u2022 1234  Netflix.Com", "R$ 55,90"],
        ["15 NOV", "\u2022\u2022\u2022\u2022 1234  Magazine Luiza - Parcela 2/10", "R$ 120,00"],
        ["20 NOV", "\u2022\u2022\u2022\u2022 1234  Supermercado Angeloni", "R$ 812,30"],
        ["22 NOV", "Estorno de Uber *Trip", "\u2212R$ 23,50"],
        ["28 NOV", "IOF de compra internacional", "R$ 1,20"],
        ["", "Total de compras de todos os cartões", "R$ 1.058,80"],
    ],
    [(40, "l"), (100, "l"), (540, "r")],
)

# Extrato no estilo Itaú: data completa, valores com sinal e linhas de saldo do dia
doc(
    "extrato-itau.pdf",
    ["Itaú Unibanco S.A.", "Extrato de conta corrente", "Período: 01/11/2026 a 30/11/2026", "emitido em 01/12/2026"],
    [
        ["data", "lançamentos", "valor (R$)", "saldo (R$)"],
        ["01/11/2026", "SALDO ANTERIOR", "", "2.500,00"],
        ["03/11/2026", "PIX TRANSF MARIA S03/11", "-150,00", ""],
        ["05/11/2026", "SALARIO EMPRESA XYZ LTDA", "6.200,00", ""],
        ["05/11/2026", "SALDO DO DIA", "", "8.550,00"],
        ["10/11/2026", "PAY CEMIG DISTRIBUICAO", "-212,45", ""],
        ["12/11/2026", "SABESP 1234567", "-98,10", ""],
        ["15/11/2026", "REND PAGO APLIC AUT MAIS", "3,21", ""],
    ],
    [(40, "l"), (110, "l"), (450, "r"), (540, "r")],
)

# Extrato no estilo Bradesco: data só no primeiro lançamento do dia, valores sem sinal e coluna de saldo
doc(
    "extrato-bradesco.pdf",
    ["Bradesco", "Extrato Mensal / Por Período", "Data de emissão 02/12/2026"],
    [
        ["Data", "Histórico", "Docto.", "Crédito (R$)", "Débito (R$)", "Saldo (R$)"],
        ["31/10/2026", "SALDO ANTERIOR", "", "", "", "1.000,00"],
        ["03/11/2026", "TRANSFERENCIA PIX REM: JOAO", "1234567", "", "200,00", "800,00"],
        ["", "CONTA DE LUZ CELESC", "7654321", "", "150,00", "650,00"],
        ["05/11/2026", "PIX RECEBIDO CLIENTE ABC", "1111111", "1.500,00", "", "2.150,00"],
        ["", "DROGARIA CATARINENSE", "2222222", "", "35,90", "2.114,10"],
        ["", "Total", "", "1.500,00", "385,90", "2.114,10"],
    ],
    [(40, "l"), (110, "l"), (330, "l"), (420, "r"), (480, "r"), (550, "r")],
)

# Mesmo extrato do Itaú, protegido com senha (como os enviados por e-mail)
src = os.path.join(OUT, "extrato-itau.pdf")
w = PdfWriter()
for p in PdfReader(src).pages:
    w.add_page(p)
w.encrypt(user_password="12345", owner_password="dono", algorithm="AES-128")
with open(os.path.join(OUT, "extrato-com-senha.pdf"), "wb") as f:
    w.write(f)
print("ok", sorted(os.listdir(OUT)))
