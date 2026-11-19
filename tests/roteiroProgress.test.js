import assert from 'node:assert/strict';
import { test } from 'node:test';
import User from '../models/userModel.js';
import express from 'express';
import { avancarProgresso, resumoRoteiro } from '../services/roteiroProgress.js';
import { criarNavegacao } from '../services/roteiroNavigation.js';
import Roteiro from '../models/roteiroModel.js';
import roteiroRouter from '../routes/roteiroRoutes.js';

const local = { nome: 'Pelourinho', tipo: 'atracao', pontoId: 'pelourinho', latitude: -12.97, longitude: -38.5, duracaoMinutos: 60 };
const plano = { parametros: { dias: 1, pessoas: 2 }, dias: [{ quantidadePontos: 1, paradas: [local, { ...local, tipo: 'almoco', localConfirmado: false }] }] };
test('acompanhamento avança na ordem, retoma visitas e preserva chegada e versão', () => {
  let p = avancarProgresso(plano, null, { acao: 'iniciar', versao: 0, dia: 0 });
  assert.equal(p.status, 'em_trajeto');
  assert.throws(() => avancarProgresso(plano, p, { acao: 'proximo', versao: p.versao }), { status: 409 });
  p = avancarProgresso(plano, p, { acao: 'chegar', versao: p.versao, origem: local }, new Date('2026-11-16T13:00:00Z'));
  p = avancarProgresso(plano, p, { acao: 'pausar', versao: p.versao });
  p = avancarProgresso(plano, p, { acao: 'retomar', versao: p.versao });
  assert.equal(p.status, 'visitando'); assert.equal(p.chegouEm, '2026-11-16T13:00:00.000Z');
  const antes = p;
  p = avancarProgresso(plano, p, { acao: 'proximo', versao: p.versao });
  assert.deepEqual(p.concluidas, ['0:0']); assert.equal(p.parada, 1); assert.deepEqual(antes.concluidas, []);
  assert.throws(() => avancarProgresso(plano, p, { acao: 'chegar', versao: p.versao, origem: local }), { status: 400 });
  p = avancarProgresso(plano, p, { acao: 'chegar', versao: p.versao, manual: true });
  p = avancarProgresso(plano, p, { acao: 'proximo', versao: p.versao });
  assert.equal(p.status, 'concluido'); assert.equal(p.concluidas.length, 2);
  assert.throws(() => avancarProgresso(plano, p, { acao: 'iniciar', dia: 0, versao: p.versao - 1 }), { status: 409 });
  p = avancarProgresso(plano, p, { acao: 'reiniciar', dia: 0, versao: p.versao });
  assert.equal(p.parada, 0); assert.deepEqual(p.concluidas, []);
});
test('resumo da listagem não leva geometria ou plano inteiro', () => {
  const resumo = resumoRoteiro({ _id: 'r', nome: 'Meu roteiro', plano });
  assert.equal(resumo.resumo.dias, 1); assert.deepEqual(resumo.resumo.pontos, ['Pelourinho']); assert.equal(resumo.plano, undefined);
});
test('rotas reais usam cache e deduplicação, e falhas não viram linha reta', async () => {
  let chamadas = 0;
  const navegar = criarNavegacao({ esperar: async () => {}, fetchImpl: async (url, opcoes) => {
    chamadas++; assert.ok(url.includes('/route/v1/driving/')); assert.ok(opcoes.headers['User-Agent']);
    return { ok: true, json: async () => ({ code: 'Ok', routes: [{ distance: 100, duration: 80, geometry: { type: 'LineString', coordinates: [[-38.5, -12.97], [-38.51, -12.98]] }, legs: [{ steps: [{ distance: 100, duration: 80, name: 'Rua A', maneuver: { type: 'depart' } }] }] }] }) };
  } });
  const [a, b] = await Promise.all([navegar(local, local), navegar(local, local)]);
  assert.equal(chamadas, 1); assert.deepEqual(a, b); assert.equal(a.instrucoes[0].fimMetros, 100);
  await navegar(local, local); assert.equal(chamadas, 1);
  const falha = criarNavegacao({ esperar: async () => {}, fetchImpl: async () => ({ ok: false, status: 503 }) });
  await assert.rejects(falha(local, local), { status: 503 });
});
test('HTTP: progresso exige sessão e dono, rejeita versão antiga e não revela trajeto de outro usuário', async () => {
  const dono = '507f1f77bcf86cd799439011', outro = '507f1f77bcf86cd799439012', id = '507f1f77bcf86cd799439013';
  const originais = { find: Roteiro.findOne, update: Roteiro.findOneAndUpdate, exists: User.exists };
  User.exists = async () => true;
  let progresso;
  Roteiro.findOne = async filtro => filtro.usuario === dono ? { _id: id, plano, progresso } : null;
  Roteiro.findOneAndUpdate = async (filtro, update) => { assert.equal(filtro.usuario, dono); progresso = update.$set.progresso; return { progresso }; };
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => { if (req.headers['x-test-user']) req.session = { userId: req.headers['x-test-user'], isLoggedIn: true }; next(); });
  app.use('/api/roteiros', roteiroRouter); app.use((err, _req, res, _next) => res.status(err.message === 'Unauthorized access' ? 401 : err.status || 500).json({ error: err.message }));
  const servidor = app.listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => servidor.once('listening', resolve));
    const url = `http://127.0.0.1:${servidor.address().port}/api/roteiros/${id}`;
    const pedido = (usuario, body = { acao: 'iniciar', versao: 0, dia: 0 }) => ({ method: 'PATCH', headers: { 'content-type': 'application/json', ...(usuario ? { 'x-test-user': usuario } : {}) }, body: JSON.stringify(body) });
    assert.equal((await fetch(url + '/progresso', pedido(null))).status, 401);
    assert.equal((await fetch(url + '/progresso', pedido(outro))).status, 404);
    assert.equal((await fetch(url + '/progresso', pedido(dono))).status, 200);
    assert.equal(progresso.status, 'em_trajeto');
    assert.equal((await fetch(url + '/progresso', pedido(dono))).status, 409);
    assert.equal((await fetch(url + '/trajeto', { ...pedido(outro), method: 'POST' })).status, 404);
  } finally { await new Promise(resolve => servidor.close(resolve)); Roteiro.findOne = originais.find; Roteiro.findOneAndUpdate = originais.update; User.exists = originais.exists; }
});
