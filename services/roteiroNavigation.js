import { falhaRoteiro, coordenadasValidas } from './roteiroValidation.js';

export function transformarRota(data) {
  const rota = data.routes?.[0];
  if (data.code !== 'Ok' || rota?.geometry?.type !== 'LineString' || !rota.geometry.coordinates?.length || !Number.isFinite(rota.distance) || !Number.isFinite(rota.duration)) throw falhaRoteiro('Não foi encontrado um caminho de ruas para esta parada.', 503);
  if (rota.geometry.coordinates.some(c => !Array.isArray(c) || !coordenadasValidas({ longitude: c[0], latitude: c[1] }))) throw falhaRoteiro('O serviço retornou um caminho inválido.', 503);
  let inicio = 0;
  const instrucoes = (rota.legs || []).flatMap(l => l.steps || []).map(s => {
    const distancia = Number.isFinite(s.distance) ? s.distance : 0;
    const passo = { inicioMetros: inicio, fimMetros: inicio + distancia, distanciaMetros: distancia, duracaoSegundos: s.duration, rua: s.name || '', manobra: s.maneuver || {} };
    inicio += distancia;
    return passo;
  });
  return { geometria: rota.geometry, distanciaMetros: rota.distance, duracaoSegundos: rota.duration, instrucoes, fonte: 'osrm', atribuicao: 'Rotas: OSRM / FOSSGIS · © OpenStreetMap' };
}

export function criarNavegacao({ fetchImpl = (...args) => fetch(...args), agora = Date.now, esperar = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  const cache = new Map(), pendentes = new Map();
  let fila = Promise.resolve(), proximaConsulta = 0, quantidade = 0;
  return async function navegar(origem, destino, transporte = 'a_pe') {
    if (!origem || !destino || !coordenadasValidas(origem) || !coordenadasValidas(destino)) throw falhaRoteiro('Informe uma localização válida para iniciar o trajeto.');
    const chave = [transporte, origem.longitude.toFixed(5), origem.latitude.toFixed(5), destino.longitude, destino.latitude].join(':');
    const salvo = cache.get(chave);
    if (salvo && agora() - salvo.hora < 300000) return salvo.rota;
    if (pendentes.has(chave)) return pendentes.get(chave);
    if (quantidade >= 5) throw falhaRoteiro('O serviço de rotas está ocupado. Tente novamente em alguns segundos.', 503);
    quantidade++;
    const tarefa = fila.catch(() => {}).then(async () => {
      // O servidor público permite no máximo uma consulta por segundo.
      await esperar(Math.max(0, proximaConsulta - agora()));
      proximaConsulta = agora() + 1100;
      const base = (transporte === 'carro' ? process.env.NAVIGATION_CAR_URL || 'https://routing.openstreetmap.de/routed-car' : process.env.NAVIGATION_FOOT_URL || 'https://routing.openstreetmap.de/routed-foot').replace(/\/$/, '');
      const coords = `${origem.longitude},${origem.latitude};${destino.longitude},${destino.latitude}`;
      try {
        const response = await fetchImpl(`${base}/route/v1/driving/${coords}?steps=true&geometries=geojson&overview=full`, { signal: AbortSignal.timeout(12000), headers: { 'User-Agent': 'Citouur/1.0 (educational tourism itinerary)' } });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const rota = transformarRota(await response.json());
        if (cache.size >= 100) cache.delete(cache.keys().next().value);
        cache.set(chave, { hora: agora(), rota });
        return rota;
      } catch (err) { if (err.status) throw err; throw falhaRoteiro('Não foi possível carregar o caminho de ruas. Tente novamente ou abra a navegação externa.', 503); }
    }).finally(() => { quantidade--; pendentes.delete(chave); });
    pendentes.set(chave, tarefa); fila = tarefa.catch(() => {});
    return tarefa;
  };
}
export const navegarAteParada = criarNavegacao();
