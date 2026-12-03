import User from '../models/userModel.js';
import Roteiro from '../models/roteiroModel.js';
import { buscarPontosTuristicos } from './pontosService.js';
import { coordenadasValidas, falhaRoteiro, validarPedido } from './roteiroValidation.js';
import { criarRoteador } from './roteiroRouting.js';
import { planejarRoteiro } from './roteiroPlanner.js';
import { recomendarPontos } from './roteiroML.js';
import { buscarRestaurantes, recomendarRestaurantes } from './restaurantesService.js';

export async function gerarESalvarRoteiro(usuario, body) {
  const parametros = validarPedido(body);
  const nome = body.nome ?? 'Meu roteiro personalizado';
  if (typeof nome !== 'string' || !nome.trim() || nome.trim().length > 120) throw falhaRoteiro('nome deve ter entre 1 e 120 caracteres.');
  if (!await User.exists({ _id: usuario })) throw falhaRoteiro('Usuário não encontrado.', 404);
  const pontos = await buscarPontosTuristicos();
  if (pontos.length > 150) throw falhaRoteiro('Catálogo acima do limite de 150 pontos.', 422);
  const locais = [...pontos.filter(coordenadasValidas), ...parametros.comerciais, ...(parametros.origem ? [parametros.origem] : [])];
  const roteador = await criarRoteador(locais, parametros.transporte);
  const recomendacao = await recomendarPontos(pontos, parametros);
  const plano = planejarRoteiro(pontos, parametros, roteador, recomendacao);
  const catalogo = await buscarRestaurantes().catch(() => []);
  const paradas = plano.dias.flatMap(d => d.paradas);
  const almocos = paradas.filter(p => p.tipo === 'almoco').length;
  const visitas = paradas.filter(p => p.tipo !== 'almoco').reduce((s,p) => s + (p.custoGrupo ?? 0), 0);
  const limite = parametros.orcamento == null ? null : Math.max(0, (parametros.orcamento - visitas) / Math.max(1, almocos) / parametros.pessoas);
  plano.orcamento = parametros.orcamento;
  for (const dia of plano.dias) dia.paradas.forEach((p,i) => {
    if (p.tipo === 'almoco') p.restaurantes = recomendarRestaurantes(catalogo, dia.paradas[i-1], dia.paradas[i+1], limite);
  });
  // Concorrência limitada: no máximo 3 consultas de geometria de cada vez.
  const trechos = plano.dias.flatMap(d => d.trechos);
  for (let i = 0; i < trechos.length; i += 3) {
    await Promise.all(trechos.slice(i, i + 3).map(async t => Object.assign(t, await roteador.detalhar(t))));
  }
  // A coleção de roteiros é a fonte de verdade; sem duplicar IDs no User.
  return Roteiro.create({ usuario, nome: nome.trim(), plano });
}
