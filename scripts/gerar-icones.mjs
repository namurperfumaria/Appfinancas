// Gera os ícones do app (favicon, PWA, apple-touch) a partir da marca escolhida
// (conceito 1 "Mira", em docs/marca/). Uso: npm run gerar-icones
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const marca = (f) => path.join(root, "docs/marca", f);
const out = (f) => path.join(root, f);

await mkdir(out("public/icons"), { recursive: true });
await mkdir(out("public/brand"), { recursive: true });

// Logos e símbolos usados na interface
const copies = {
  "conceito1-horizontal.svg": "public/brand/logo-horizontal.svg",
  "conceito1-horizontal-escuro.svg": "public/brand/logo-horizontal-escuro.svg",
  "conceito1-simbolo.svg": "public/brand/simbolo.svg",
  "conceito1-simbolo-escuro.svg": "public/brand/simbolo-escuro.svg",
  "conceito1-icone-app.svg": "public/icons/icon-maskable.svg",
};
for (const [from, to] of Object.entries(copies)) await copyFile(marca(from), out(to));

// Ícone "any": mesmo desenho do ícone do app, com cantos arredondados.
const appIcon = await readFile(marca("conceito1-icone-app.svg"), "utf8");
const rounded = appIcon
  .replace("<defs>", '<defs><clipPath id="r"><rect width="512" height="512" rx="112"/></clipPath>')
  .replace('<rect width="512" height="512" fill="url(#bg1)"/>', '<g clip-path="url(#r)"><rect width="512" height="512" fill="url(#bg1)"/>')
  .replace("</svg>", "</g></svg>");
await writeFile(out("public/icons/icon.svg"), rounded);

// Favicon: símbolo que troca de cor conforme o tema do navegador.
const sym = await readFile(marca("conceito1-simbolo.svg"), "utf8");
const favicon = sym
  .replace("<title>", '<style>.s{fill:#1D3A6E;stroke:#1D3A6E}.d{fill:#B8892F}@media (prefers-color-scheme:dark){.s{fill:#F4F6FA;stroke:#F4F6FA}.d{fill:#D9B26A}}</style><title>')
  .replace('fill="none" stroke="#1D3A6E"', 'class="s" style="fill:none"')
  .replaceAll('fill="#1D3A6E"', 'class="s" style="stroke:none"')
  .replace('fill="#B8892F"', 'class="d"');
await writeFile(out("app/icon.svg"), favicon);

const png = (svg, size, file) => sharp(Buffer.from(svg), { density: 384 }).resize(size, size).png().toFile(out(file));
await png(rounded, 192, "public/icons/icon-192.png");
await png(rounded, 512, "public/icons/icon-512.png");
await png(appIcon, 192, "public/icons/icon-maskable-192.png");
await png(appIcon, 512, "public/icons/icon-maskable-512.png");
await png(appIcon, 180, "app/apple-icon.png"); // iOS arredonda sozinho
console.log("Ícones gerados.");
