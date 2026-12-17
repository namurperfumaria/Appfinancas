/**
 * Extrai o texto de um PDF, linha por linha, usando pdfjs.
 * Roda no navegador (o arquivo não sai do aparelho) e também no Node (testes).
 */

export class PdfPasswordError extends Error {
  constructor(readonly incorrect: boolean) {
    super(incorrect ? "Senha do PDF incorreta." : "Este PDF tem senha.");
    this.name = "PdfPasswordError";
  }
}

interface TextItemLike {
  str: string;
  transform: number[];
  width?: number;
}

/** Agrupa os pedaços de texto de uma página em linhas, pela altura (y) e depois pela posição (x). */
export function itemsToLines(items: TextItemLike[]): string[] {
  const rows: { y: number; parts: { x: number; w: number; s: string }[] }[] = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const x = it.transform[4];
    const y = it.transform[5];
    const h = Math.abs(it.transform[3]) || 10;
    const tol = Math.max(2, h * 0.4);
    let row = rows.find((r) => Math.abs(r.y - y) <= tol);
    if (!row) {
      row = { y, parts: [] };
      rows.push(row);
    }
    row.parts.push({ x, w: it.width ?? it.str.length * h * 0.5, s: it.str });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map((r) => {
    r.parts.sort((a, b) => a.x - b.x);
    let out = "";
    let lastEnd = -Infinity;
    for (const p of r.parts) {
      const gap = p.x - lastEnd;
      out += out && gap > 1 ? " " : "";
      out += p.s;
      lastEnd = p.x + p.w;
    }
    return out.replace(/\s+/g, " ").trim();
  });
}

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let pdfjsPromise: Promise<PdfJs> | null = null;

async function loadPdfJs(): Promise<PdfJs> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist/legacy/build/pdf.mjs").then((pdfjs) => {
      if (typeof window !== "undefined" && !pdfjs.GlobalWorkerOptions.workerSrc) {
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
      }
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

const MAX_PAGES = 40;

/** Retorna as linhas de texto de cada página. Lança `PdfPasswordError` se o PDF tiver senha. */
export async function extractPdfLines(bytes: ArrayBuffer | Uint8Array, password?: string): Promise<string[][]> {
  const pdfjs = await loadPdfJs();
  const data = bytes instanceof Uint8Array ? new Uint8Array(bytes) : new Uint8Array(bytes.slice(0));
  const task = pdfjs.getDocument({ data, password, disableFontFace: true, useSystemFonts: false, verbosity: 0 });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    if (e && typeof e === "object" && (e as { name?: string }).name === "PasswordException") {
      const code = (e as { code?: number }).code;
      throw new PdfPasswordError(code === pdfjs.PasswordResponses.INCORRECT_PASSWORD);
    }
    throw new Error("Não consegui abrir este PDF. Ele pode estar corrompido.");
  }
  try {
    const pages: string[][] = [];
    const total = Math.min(doc.numPages, MAX_PAGES);
    for (let n = 1; n <= total; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      pages.push(itemsToLines(content.items.filter((it): it is TextItemLike & typeof it => "str" in it)));
      page.cleanup();
    }
    return pages;
  } finally {
    await task.destroy();
  }
}
