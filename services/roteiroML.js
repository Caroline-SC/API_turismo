import { executarPython } from '../scripts/python.js';
import { coordenadasValidas, falhaRoteiro } from './roteiroValidation.js';
import { createHash } from 'node:crypto';
import { stat } from 'node:fs/promises';
const modeloPath = new URL('../ml/artifacts/recommender.joblib', import.meta.url);
const cache = new Map();
const pendentes = new Map();
let ativos = 0;
export async function recomendarPontos(pontos, parametros) {
  const validos = pontos.filter(coordenadasValidas).map(p => ({
    id: p.id, categorias: p.categorias, gratuito: p.gratuito,
    tempoVisitaMinutos: p.tempoVisitaMinutos, latitude: p.latitude, longitude: p.longitude,
  }));
  let modelo;
  try { modelo = await stat(modeloPath); }
  catch { throw falhaRoteiro('Arquivo do modelo não encontrado. Execute npm run ml:train no backend.', 503); }
  const chave = createHash('sha256').update(JSON.stringify({ validos, parametros, versao: modelo.mtimeMs })).digest('hex');
  const anterior = cache.get(chave);
  if (anterior && Date.now() - anterior.hora < 300000) return anterior.resultado;
  if (pendentes.has(chave)) return pendentes.get(chave);
  if (ativos >= 2) throw falhaRoteiro('Planejador ocupado. Tente novamente em instantes.', 503);
  ativos++;
  const tarefa = inferir(validos, parametros).then(resultado => {
    if (cache.size >= 32) cache.delete(cache.keys().next().value);
    cache.set(chave, { resultado, hora: Date.now() });
    return resultado;
  }).finally(() => { ativos--; pendentes.delete(chave); });
  pendentes.set(chave, tarefa);
  return tarefa;
}

async function inferir(validos, parametros) {
  try {
    const result = JSON.parse(await executarPython('predict.py', [], { pontos: validos, parametros }, 120000));
    if (!result.modelo || validos.some(p => !Number.isFinite(result.scores?.[p.id]))) throw new Error('Modelo retornou pontuações inválidas.');
    return result;
  } catch (err) {
    console.error('Falha no modelo de roteiros:', err.message);
    if (err.message.includes('limite de execução')) throw falhaRoteiro('O modelo demorou mais de dois minutos para responder. Tente novamente e verifique a carga do computador.', 503);
    if (err.code === 'ENOENT') throw falhaRoteiro('Executável Python não encontrado. Verifique PYTHON_BIN ou o ambiente .venv.', 503);
    throw falhaRoteiro('Modelo Python indisponível. Configure o Python, instale ml/requirements.txt e execute npm run ml:train.', 503);
  }
}
