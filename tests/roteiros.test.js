import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { validarPedido } from '../services/roteiroValidation.js';
import { criarRoteador } from '../services/roteiroRouting.js';
import { planejarRoteiro } from '../services/roteiroPlanner.js';
import roteiroRouter from '../routes/roteiroRoutes.js';
import User from '../models/userModel.js';
import Roteiro from '../models/roteiroModel.js';

const pontos = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, nome: `Ponto ${i}`, latitude: -12.97 + i * 0.001, longitude: -38.50,
  categorias: [i % 2 ? 'historico' : 'cultural'], gratuito: i % 2 === 0, precoPorPessoa: 20, tempoVisitaMinutos: 45 }));
const restaurante = { nome: 'Restaurante de teste', latitude: -12.97, longitude: -38.50, precoPorPessoa: 35 };
const base = { dias: 2, horaInicio: '09:00', horaFim: '18:00', pessoas: 3, interesses: ['histórico', 'cultural'], comerciais: [restaurante] };
async function gerar(body = {}, lista = pontos) {
  const pedido = validarPedido({ ...base, ...body });
  const roteador = await criarRoteador([...lista, ...pedido.comerciais, ...(pedido.origem ? [pedido.origem] : [])], pedido.transporte);
  return planejarRoteiro(lista, pedido, roteador);
}
const minute = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };

test('dias sem repetições, limite de 5, almoço, horários e custos por grupo', async () => {
  const plano = await gerar({ pontosObrigatorios: ['p10', 'p11'] });
  assert.equal(plano.dias.length, 2);
  const ids = plano.dias.flatMap(d => d.pontosIds);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes('p10') && ids.includes('p11'));
  for (const dia of plano.dias) {
    assert.ok(dia.quantidadePontos >= 1 && dia.quantidadePontos <= 5);
    assert.equal(dia.quantidadePontos, dia.pontosIds.length);
    const almoco = dia.paradas.filter(p => p.tipo === 'almoco');
    assert.equal(almoco.length, 1);
    assert.equal(almoco[0].comercial, true);
    assert.equal(almoco[0].localConfirmado, true);
    assert.equal(almoco[0].custoGrupo, 105);
    assert.ok(minute(almoco[0].inicio) >= 660 && minute(almoco[0].inicio) <= 840);
    let fim = 540;
    for (const parada of dia.paradas) {
      assert.ok(minute(parada.inicio) >= fim);
      assert.equal(minute(parada.fim) - minute(parada.inicio), parada.duracaoMinutos);
      fim = minute(parada.fim);
    }
    assert.ok(fim <= 1080);
    assert.equal(dia.custoTotalEstimado, dia.paradas.reduce((s, p) => s + p.custoGrupo, 0));
    for (const trecho of dia.trechos) {
      assert.ok(trecho.navegacaoUrl.includes('api=1'));
      assert.equal(trecho.geometria, null);
      assert.equal(minute(trecho.chegada) - minute(trecho.saida), trecho.duracaoMinutos);
      const destino = dia.paradas.find(p => p.localId === trecho.destinoId);
      assert.ok(minute(trecho.chegada) <= minute(destino.inicio));
    }
  }
});

test('grupo maior aumenta permanência; preços desconhecidos não viram zero', async () => {
  const um = await gerar({ dias: 1, pessoas: 1, pontosObrigatorios: ['p0'] });
  const dez = await gerar({ dias: 1, pessoas: 10, pontosObrigatorios: ['p0'] });
  const duracao = p => p.dias[0].paradas.find(x => x.pontoId === 'p0').duracaoMinutos;
  assert.ok(duracao(dez) > duracao(um));
  const semDados = await gerar({ dias: 1, comerciais: [] }, [{ ...pontos[1], precoPorPessoa: null }]);
  assert.equal(semDados.custoTotalEstimado, null);
  assert.equal(semDados.dias[0].paradas.find(p => p.tipo === 'almoco').localConfirmado, false);
});

test('restaurante só entra quando a janela diária cruza 12h–13h, incluindo os limites exatos', async () => {
  const lista = pontos.slice(0, 3).map(p => ({ ...p, gratuito: true }));
  for (const [horaInicio, horaFim, esperado] of [
    ['08:00', '11:00', 0], ['09:00', '12:00', 0], ['13:00', '17:00', 0], ['18:00', '21:00', 0],
    ['10:00', '13:00', 1], ['12:00', '15:00', 1], ['12:30', '15:00', 1], ['10:01', '12:01', 1],
  ]) {
    const plano = await gerar({ dias: 1, pessoas: 1, horaInicio, horaFim }, lista);
    const dia = plano.dias[0];
    assert.equal(dia.paradas.filter(p => p.tipo === 'almoco').length, esperado, `${horaInicio}–${horaFim}`);
    assert.ok(dia.paradas.every(p => minute(p.inicio) >= minute(horaInicio) && minute(p.fim) <= minute(horaFim)));
    if (!esperado) {
      assert.equal(dia.custoConhecido, 0);
      assert.ok(!dia.trechos.some(t => t.destinoId.startsWith('comercial:')));
      assert.ok(!plano.avisos.some(a => a.includes('Almoço reservado')));
    }
  }
});

test('interesses e proximidade influenciam a seleção', async () => {
  const lista = pontos.map((p, i) => ({ ...p, categorias: i === 11 ? ['praia'] : ['historico'], latitude: i === 10 ? -13.8 : p.latitude }));
  const plano = await gerar({ dias: 1, interesses: ['praia'] }, lista);
  assert.ok(plano.dias[0].pontosIds.includes('p11'));
  assert.ok(!plano.dias[0].pontosIds.includes('p10'));
});

test('pontuações do modelo realmente alteram a escolha das atrações', async () => {
  const pedido = validarPedido({ ...base, dias: 1 });
  const lista = pontos.slice(0, 6).map(p => ({ ...p, latitude: -12.97, categorias: [] }));
  const router = await criarRoteador([...lista, ...pedido.comerciais], pedido.transporte);
  const scores = Object.fromEntries(lista.map(p => [p.id, p.id === 'p5' ? 5 : 0]));
  const plano = planejarRoteiro(lista, pedido, router, { scores, modelo: { origemTreinamento: 'teste' } });
  assert.ok(plano.dias[0].pontosIds.includes('p5'));
});

test('encaixa Dique de manhã, praia até as 15h e Farol no fim da tarde', async () => {
  const lista = [
    { ...pontos[0], nome: 'Dique do Tororó', imagemUrl: 'https://example.com/dique.jpg' },
    { ...pontos[1], nome: 'Praia do Porto da Barra', categorias: ['praia'] },
    { ...pontos[2], nome: 'Farol da Barra', categorias: ['praia', 'historico'] },
  ];
  const pedido = { dias: 1, pontosObrigatorios: lista.map(p => p.id) };
  const plano = await gerar(pedido, lista);
  const [dique, praia, farol] = lista.map(p => plano.dias[0].paradas.find(x => x.pontoId === p.id));
  assert.ok(dique.inicio < '12:00');
  assert.equal(dique.imagemUrl, lista[0].imagemUrl);
  assert.ok(praia.inicio >= '07:00' && praia.fim <= '15:00');
  assert.ok(farol.inicio >= '16:30');
  const semNoite = await gerar({ ...pedido, horaFim: '16:00' }, lista);
  assert.ok(semNoite.dias[0].paradas.find(p => p.pontoId === farol.pontoId).fim <= '16:00');
  await assert.rejects(gerar({ dias: 1, pontosObrigatorios: [praia.pontoId], horaInicio: '15:00', horaFim: '18:00' }, lista), { status: 422 });
});

test('rejeita parâmetros, obrigatórios inválidos e planos impossíveis', async () => {
  for (const body of [{ dias: 0 }, { dias: 1.5 }, { pessoas: 0 }, { horaInicio: '25:00' }, { horaFim: '10:00' }, { horaInicio: '22:00', horaFim: '02:00' }, { interesses: 'historico' }, { comerciais: [{ nome: 'X', latitude: null }] }]) {
    assert.throws(() => validarPedido({ ...base, ...body }), { status: 400 });
  }
  await assert.rejects(gerar({ pontosObrigatorios: ['inexistente'] }), { status: 400 });
  await assert.rejects(gerar({ pontosObrigatorios: ['p0'] }, [{ ...pontos[0], latitude: null }, pontos[1]]), { status: 422 });
  await assert.rejects(gerar({ dias: 14 }), { status: 422 });
  await assert.rejects(gerar({ dias: 1, horaInicio: '11:00', horaFim: '13:00' }, [{ ...pontos[0], tempoVisitaMinutos: 200 }]), { status: 422 });
});

test('OSRM fornece matriz, geometria e manobras; erro não inventa ruas', async () => {
  const anterior = process.env.OSRM_URL, fetchOriginal = globalThis.fetch;
  process.env.OSRM_URL = 'https://osrm.example';
  globalThis.fetch = async url => ({ ok: true, json: async () => String(url).includes('/table/')
    ? { code: 'Ok', distances: [[0, 1000], [1200, 0]], durations: [[0, 120], [180, 0]] }
    : { code: 'Ok', routes: [{ geometry: { type: 'LineString', coordinates: [[-38.5, -12.97], [-38.5, -12.969]] }, legs: [{ steps: [{ distance: 1000, duration: 120, name: 'Rua teste', maneuver: { type: 'turn' } }] }] }] } });
  try {
    const router = await criarRoteador(pontos.slice(0, 2), 'carro');
    const t = router.trecho(pontos[0], pontos[1]);
    assert.equal(t.distanciaKm, 1);
    assert.equal(t.duracaoMinutos, 2);
    assert.equal((await router.detalhar(t)).geometria.type, 'LineString');
    globalThis.fetch = async () => { throw new Error('offline'); };
    await assert.rejects(criarRoteador(pontos.slice(0, 2), 'carro'), { status: 503 });
  } finally {
    globalThis.fetch = fetchOriginal;
    if (anterior === undefined) delete process.env.OSRM_URL; else process.env.OSRM_URL = anterior;
  }
});

test('HTTP: geração salva no dono da sessão; leitura e exclusão isoladas por usuário', async () => {
  const fetchOriginal = globalThis.fetch;
  const original = { exists: User.exists, create: Roteiro.create, findOne: Roteiro.findOne, delete: Roteiro.findOneAndDelete };
  const dono = '507f1f77bcf86cd799439011', outro = '507f1f77bcf86cd799439012', id = '507f1f77bcf86cd799439013';
  let salvo;
  User.exists = async () => true;
  Roteiro.create = async doc => (salvo = { ...doc, _id: id });
  Roteiro.findOne = async f => f.usuario === salvo.usuario && f._id === id ? salvo : null;
  Roteiro.findOneAndDelete = async f => f.usuario === salvo.usuario && f._id === id ? salvo : null;
  globalThis.fetch = async () => ({ ok: true, text: async () => 'id,nome,bairro,categoria,gratuito,latitude,longitude,preco_por_pessoa,tempo_visita_minutos\np1,Ponto,Centro,historico,nao,-12.97,-38.5,20,45' });
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { if (req.headers['x-test-user']) req.session = { userId: req.headers['x-test-user'], isLoggedIn: true }; next(); });
  app.use('/api/roteiros', roteiroRouter);
  app.use((err, req, res, next) => res.status(err.message === 'Unauthorized access' ? 401 : err.status || 500).json({ error: err.message }));
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const url = `http://127.0.0.1:${server.address().port}/api/roteiros`;
    assert.equal((await fetchOriginal(url)).status, 401);
    const r = await fetchOriginal(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-user': dono }, body: JSON.stringify({ ...base, dias: 1, usuario: outro, nome: '  Férias em Salvador  ' }) });
    assert.equal(r.status, 201, await r.clone().text());
    assert.equal((await r.json()).roteiro.usuario, dono);
    assert.equal(salvo.nome, 'Férias em Salvador');
    assert.equal(salvo.plano.motor, 'python_random_forest_com_beam_search');
    assert.equal(salvo.plano.modelo.modelo, 'RandomForestRegressor');
    const repetido = await fetchOriginal(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-test-user': dono }, body: JSON.stringify({ ...base, dias: 1, usuario: outro, nome: 'Férias em Salvador' }) });
    assert.equal(repetido.status, 201, await repetido.clone().text());
    assert.equal(salvo.plano.dias[0].paradas.find(p => p.tipo === 'atracao').custoGrupo, 60);
    const leitura = await fetchOriginal(`${url}/${id}`, { headers: { 'x-test-user': dono } });
    assert.equal(leitura.status, 200);
    assert.equal((await leitura.json()).roteiro.nome, 'Férias em Salvador');
    assert.equal((await fetchOriginal(`${url}/${id}`, { headers: { 'x-test-user': outro } })).status, 404);
    assert.equal((await fetchOriginal(`${url}/${id}`, { method: 'DELETE', headers: { 'x-test-user': outro } })).status, 404);
    assert.equal((await fetchOriginal(`${url}/${id}`, { method: 'DELETE', headers: { 'x-test-user': dono } })).status, 200);
    assert.equal((await fetchOriginal(`${url}/errado`, { headers: { 'x-test-user': dono } })).status, 400);
  } finally {
    await new Promise(resolve => server.close(resolve));
    globalThis.fetch = fetchOriginal;
    User.exists = original.exists;
    Roteiro.create = original.create;
    Roteiro.findOne = original.findOne;
    Roteiro.findOneAndDelete = original.delete;
  }
});
