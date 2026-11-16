import { parse } from 'csv-parse/sync';

const SHEET_ID = process.env.GOOGLE_SHEET_ID;
const CSV_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=csv`;

let cachePontos = null;
let ultimaAtualizacao = 0;
let carregamento = null;
const TEMPO_CACHE = 1000 * 60; // Atualizações de fotos aparecem no catálogo em até um minuto.

const numeroPositivo = (valor, maximo) => {
  if (valor == null || valor.trim() === '') return null;
  const n = Number(valor.trim().replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= maximo ? n : null;
};

const parseCoordenada = (valor, limite) => {
  if (valor == null || valor.trim() === '') return null;

  let texto = valor.trim();
  // A planilha pode exportar -12.971800 como -12.971.800 (ou -12971800).
  // Nesses formatos, os valores estão em milionésimos de grau.
  const agrupado = /^[+-]?\d{1,3}(?:\.\d{3}){2}$/.test(texto);
  const micrograus = /^[+-]?\d{7,9}$/.test(texto);
  let coordenada;
  if (agrupado || micrograus) {
    coordenada = Number(texto.replaceAll('.', '')) / 1_000_000;
  } else {
    texto = texto.replace(',', '.');
    coordenada = /^[+-]?\d+(?:\.\d+)?$/.test(texto) ? Number(texto) : NaN;
  }
  return Number.isFinite(coordenada) && Math.abs(coordenada) <= limite
    ? coordenada
    : null;
};

export const buscarPontosTuristicos = async () => {
  const agora = Date.now();

  if (cachePontos && agora - ultimaAtualizacao < TEMPO_CACHE) {
    return cachePontos;
  }
  if (carregamento) return carregamento;
  carregamento = carregarPlanilha();
  try { return await carregamento; } finally { carregamento = null; }
};

async function carregarPlanilha() {
  const response = await fetch(CSV_URL, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) {
    throw new Error('Falha ao buscar planilha de pontos turísticos');
  }

  const csvTexto = await response.text();

  const registros = parse(csvTexto, {
    bom: true,
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });

  cachePontos = registros.map((item) => ({
    id: item.id,
    nome: item.nome,
    bairro: item.bairro,
    latitude: parseCoordenada(item.latitude, 90),
    longitude: parseCoordenada(item.longitude, 180),
    precoPorPessoa: numeroPositivo(item.preco_por_pessoa, 100000),
    tempoVisitaMinutos: numeroPositivo(item.tempo_visita_minutos, 720) || 60,
    categorias: item.categoria ? item.categoria.split(';').map((c) => c.trim()) : [],
    gratuito: item.gratuito?.toLowerCase() === 'sim',
    historiaResumida: item.historia_resumida,
    dicas: item.dicas,
    imagemUrl: item.imagem_url || null,
    // Transforma "1549 - Texto | 1600 - Texto" em uma lista estruturada:
    historiaLonga: item.historia_longa
      ? item.historia_longa.split('|').map((bloco) => {
          const [ano, ...resto] = bloco.trim().split(' - ');
          return {
            ano: ano.trim(),
            texto: resto.join(' - ').trim(),
          };
        })
      : [],
  }));

  ultimaAtualizacao = Date.now();
  return cachePontos;
}
