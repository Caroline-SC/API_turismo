import { parse } from 'csv-parse/sync';
import { readFile } from 'node:fs/promises';
import { coordenadasValidas } from './roteiroValidation.js';

let cache, atualizado = 0;
const numero = v => String(v ?? '').trim() ? Number(String(v).replace(',', '.')) : NaN;
export function faixaPreco(preco) { return preco <= 50 ? 'economico' : preco <= 100 ? 'moderado' : 'premium'; }
export async function buscarRestaurantes() {
  if (cache && Date.now() - atualizado < 60000) return cache;
  const id = process.env.GOOGLE_RESTAURANTES_SHEET_ID;
  let csv;
  if (id) {
    const resposta = await fetch(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/export?format=csv`, { signal: AbortSignal.timeout(15000) });
    if (!resposta.ok) throw new Error('Falha ao consultar a planilha de restaurantes.');
    csv = await resposta.text();
  } else csv = await readFile(new URL('../restaurantes.csv', import.meta.url), 'utf8');
  cache = parse(csv, { columns: true, bom: true, skip_empty_lines: true, trim: true }).map(r => ({
    id: r.id, nome: r.nome, bairro: r.bairro, culinaria: r.culinaria, endereco: r.endereco,
    latitude: numero(r.latitude), longitude: numero(r.longitude), precoPorPessoa: numero(r.preco_por_pessoa), imagemUrl: r.imagem_url || null,
  })).filter(r => r.id && r.nome && coordenadasValidas(r) && Number.isFinite(r.precoPorPessoa) && r.precoPorPessoa >= 0)
    .map(r => ({ ...r, faixaPreco: faixaPreco(r.precoPorPessoa) }));
  atualizado = Date.now();
  return cache;
}

export function recomendarRestaurantes(lista, anterior, proximo, limite = null) {
  const referencias = [anterior, proximo].filter(p => p && coordenadasValidas(p));
  if (!referencias.length) return [];
  const rad = n => n * Math.PI / 180;
  const km = (a,b) => 12742 * Math.asin(Math.sqrt(Math.min(1, Math.sin(rad(b.latitude-a.latitude)/2)**2 + Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(rad(b.longitude-a.longitude)/2)**2)));
  const candidatos = lista.map(r => {
    const ds = referencias.map(p => km(p,r));
    const desvio = referencias.length === 2 ? Math.max(0, ds[0]+ds[1]-km(...referencias)) : ds[0];
    return { ...r, distanciaKm: Math.min(...ds), desvio };
  }).filter(r => r.distanciaKm <= 3 || (referencias.length === 2 && r.desvio <= 1.5)).sort((a,b) => a.desvio-b.desvio || a.distanciaKm-b.distanciaKm);
  if (limite != null) return candidatos.filter(r => r.precoPorPessoa <= limite && r.faixaPreco === faixaPreco(limite)).slice(0,3);
  return ['economico','moderado','premium'].map(f => candidatos.find(r => r.faixaPreco === f)).filter(Boolean);
}
