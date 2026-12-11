import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const caminho = (...p) => path.join(RAIZ, ...p);

// Leitor de CSV simples (aspas duplas, vírgula dentro de aspas, "" como aspas).
export function lerCsv(arquivo) {
  const txt = fs.readFileSync(arquivo, 'utf8').replace(/^﻿/, '');
  const sep = txt.split('\n')[0].includes(';') && !txt.split('\n')[0].includes(',') ? ';' : ',';
  const linhas = [];
  let campo = '', linha = [], aspas = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (aspas) {
      if (c === '"' && txt[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; }
    else if (c === '\n') { linha.push(campo); linhas.push(linha); linha = []; campo = ''; }
    else if (c !== '\r') campo += c;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  const [cab, ...resto] = linhas.filter(l => l.some(v => v.trim()));
  return resto.map(l => Object.fromEntries(cab.map((k, i) => [k.trim(), (l[i] ?? '').trim()])));
}

export function lerJson(arquivo, padrao) {
  try { return JSON.parse(fs.readFileSync(arquivo, 'utf8')); } catch { return padrao; }
}
export function gravarJson(arquivo, dados) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, JSON.stringify(dados, null, 2) + '\n');
}
export const sim = v => /^(sim|s|1|true|x)$/i.test(v || '');
export const config = () => lerJson(caminho('site.config.json'), {});
export const ofertas = () => lerCsv(caminho('catalogo/ofertas.csv')).filter(o => o.produto && o.loja);
export const segmentos = () => lerCsv(caminho('catalogo/segmentos.csv'));
export const categorias = () => lerCsv(caminho('catalogo/categorias.csv'));

// Arquivo de conteúdo: cabeçalho "chave: valor" (listas com "- item"), linha "---", depois o texto.
export function lerConteudo(arquivo) {
  const txt = fs.readFileSync(arquivo, 'utf8').replace(/^﻿/, '').replace(/\r/g, '');
  const corte = txt.indexOf('\n---');
  const cab = corte < 0 ? txt : txt.slice(0, corte);
  const dados = { slug: path.basename(arquivo, '.md'), corpo: corte < 0 ? '' : txt.slice(corte + 4).trim() };
  let lista = null;
  for (const l of cab.split('\n')) {
    if (!l.trim()) continue;
    if (l.startsWith('- ') && lista) { lista.push(l.slice(2).trim()); continue; }
    const m = l.match(/^([\w]+):\s*(.*)$/);
    if (!m) continue;
    if (m[2]) { dados[m[1]] = m[2].trim(); lista = null; } else dados[m[1]] = lista = [];
  }
  return dados;
}
export function lerPasta(pasta) {
  const dir = caminho(pasta);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.md')).sort().map(f => lerConteudo(path.join(dir, f)));
}

export async function buscarJson(url, opcoes = {}, tentativas = 2) {
  for (let t = 0; ; t++) {
    try {
      const r = await fetch(url, { ...opcoes, signal: AbortSignal.timeout(15000) });
      const corpo = await r.text();
      if (!r.ok) throw new Error(`HTTP ${r.status}: ${corpo.slice(0, 200)}`);
      return JSON.parse(corpo);
    } catch (e) {
      if (t >= tentativas) throw e;
      await new Promise(ok => setTimeout(ok, 1500 * (t + 1)));
    }
  }
}
