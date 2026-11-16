import { falhaRoteiro } from './roteiroValidation.js';

export function distanciaKm(a, b) {
  const rad = n => n * Math.PI / 180;
  const dlat = rad(b.latitude - a.latitude), dlon = rad(b.longitude - a.longitude);
  const v = Math.sin(dlat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dlon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, v)));
}
export function linkNavegacao(a, b, transporte) {
  const params = new URLSearchParams({ api: '1', origin: `${a.latitude},${a.longitude}`, destination: `${b.latitude},${b.longitude}`, travelmode: transporte === 'carro' ? 'driving' : 'walking' });
  return `https://www.google.com/maps/dir/?${params}`;
}
// URL configurada pelo administrador; não aceita endpoints enviados pelo cliente.
export async function criarRoteador(locais, transporte) {
  const base = process.env.OSRM_URL?.replace(/\/$/, '');
  let tabela;
  const indices = new Map(locais.map((p, i) => [p.id, i]));
  if (base && transporte === 'carro') {
    const coords = locais.map(p => `${p.longitude},${p.latitude}`).join(';');
    try {
      const r = await fetch(`${base}/table/v1/driving/${coords}?annotations=distance,duration`, { signal: AbortSignal.timeout(10000) });
      tabela = await r.json();
      if (!r.ok || tabela.code !== 'Ok' || !tabela.distances || !tabela.durations) throw new Error('Tabela indisponível');
    } catch {
      throw falhaRoteiro('Não foi possível consultar as rotas de rua. Tente novamente ou desative OSRM_URL para usar estimativas.', 503);
    }
  }
  function trecho(a, b) {
    const i = indices.get(a.id), j = indices.get(b.id);
    const real = tabela && i !== undefined && j !== undefined;
    const km = real ? tabela.distances[i][j] / 1000 : distanciaKm(a, b) * 1.3;
    if (real && (tabela.distances[i][j] == null || tabela.durations[i][j] == null)) return null;
    const duracao = real ? tabela.durations[i][j] / 60 : km / (transporte === 'carro' ? 18 : 4) * 60;
    return { origemId: a.id, destinoId: b.id, origem: { latitude: a.latitude, longitude: a.longitude }, destino: { latitude: b.latitude, longitude: b.longitude },
      distanciaKm: Math.round(km * 1000) / 1000, duracaoMinutos: Math.ceil(duracao), fonte: real ? 'osrm' : 'estimativa_geografica',
      geometria: null, navegacaoUrl: linkNavegacao(a, b, transporte), instrucoes: [] };
  }
  async function detalhar(t) {
    if (t.fonte !== 'osrm') return t;
    const coords = `${t.origem.longitude},${t.origem.latitude};${t.destino.longitude},${t.destino.latitude}`;
    try {
      const r = await fetch(`${base}/route/v1/driving/${coords}?steps=true&geometries=geojson&overview=full`, { signal: AbortSignal.timeout(10000) });
      const data = await r.json();
      if (!r.ok || data.code !== 'Ok' || !data.routes?.[0]?.geometry) throw new Error();
      return { ...t, geometria: data.routes[0].geometry, instrucoes: data.routes[0].legs.flatMap(l => l.steps.map(s => ({ distanciaMetros: s.distance, duracaoSegundos: s.duration, rua: s.name, manobra: s.maneuver }))) };
    } catch { throw falhaRoteiro('Falha ao obter o desenho das ruas. Tente gerar novamente.', 503); }
  }
  return { trecho, detalhar, fonte: tabela ? 'osrm' : 'estimativa_geografica' };
}
