import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import userRouter from '../routes/userRoutes.js';
import User from '../models/userModel.js';
import Roteiro from '../models/roteiroModel.js';
import { pontosVisitados } from '../utils/visitados.js';

test('visitados vem das atrações concluídas, sem duplicar pontos ou contar almoço', () => {
  const roteiro = { progresso: { concluidas: ['0:0', '0:1', '0:2', 'errado'] }, plano: { dias: [{ paradas: [{ tipo: 'atracao', pontoId: 'pelourinho' }, { tipo: 'almoco' }, { tipo: 'atracao', pontoId: 'pelourinho' }] }] } };
  assert.deepEqual(pontosVisitados([roteiro, roteiro]), ['pelourinho']);
});
test('HTTP: favoritos são idempotentes, pertencem à sessão e voltam com seus pontos reais', async () => {
  const dono = '507f1f77bcf86cd799439011', outro = '507f1f77bcf86cd799439012';
  const usuarios = new Map([[dono, { _id: dono, name: 'Conta A', favoritos: [], interesses: [] }], [outro, { _id: outro, name: 'Conta B', favoritos: ['farol'], interesses: [] }]]);
  const originais = { find: User.findById, exists: User.exists, update: User.findByIdAndUpdate, roteiros: Roteiro.find, fetch: globalThis.fetch };
  User.exists = async filtro => usuarios.has(String(filtro._id));
  User.findById = async id => usuarios.get(String(id));
  User.findByIdAndUpdate = async (id, update) => {
    const user = usuarios.get(String(id)); if (!user) return null;
    if (update.$addToSet) user.favoritos = [...new Set([...user.favoritos, update.$addToSet.favoritos])];
    if (update.$pull) user.favoritos = user.favoritos.filter(p => p !== update.$pull.favoritos);
    return user;
  };
  Roteiro.find = filtro => ({ select: () => ({ lean: async () => [{ progresso: { concluidas: ['0:0'] }, plano: { dias: [{ paradas: [{ tipo: 'atracao', pontoId: filtro.usuario === dono ? 'pelourinho' : 'farol' }] }] } }] }) });
  globalThis.fetch = async () => ({ ok: true, text: async () => 'id,nome,bairro,categoria,imagem_url\npelourinho,Pelourinho,Centro,historic,https://example.com/pelo.jpg\nfarol,Farol,Barra,cultural,https://example.com/farol.jpg' });
  const app = express(); app.use(express.json());
  app.use((req, _res, next) => { if (req.headers['x-test-user']) req.session = { userId: req.headers['x-test-user'], isLoggedIn: true }; next(); });
  app.use('/api/users', userRouter); app.use((err, _req, res, _next) => res.status(err.message === 'Unauthorized access' ? 401 : err.status || 500).json({ error: err.message }));
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/users`;
    const request = (url, usuario, body) => originais.fetch(base + url, { method: body ? 'PUT' : 'GET', headers: { 'content-type': 'application/json', ...(usuario ? { 'x-test-user': usuario } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    assert.equal((await request('/favoritos/pelourinho', null, { favoritado: true })).status, 401);
    for (let i = 0; i < 2; i++) assert.equal((await request('/favoritos/pelourinho', dono, { favoritado: true, usuario: outro })).status, 200);
    assert.deepEqual(usuarios.get(dono).favoritos, ['pelourinho']);
    const a = await (await request('/favoritos?usuario=' + outro, dono)).json();
    const b = await (await request('/favoritos', outro)).json();
    assert.deepEqual(a.ids, ['pelourinho']); assert.deepEqual(a.favoritos.map(p => p.id), ['pelourinho']);
    assert.deepEqual(b.ids, ['farol']); assert.equal(a.favoritos[0].nome, 'Pelourinho');
    const resumo = await (await request('/favoritos?resumo=true', dono)).json();
    assert.equal(resumo.favoritos[0].id, 'pelourinho'); assert.equal(Object.hasOwn(resumo.favoritos[0], 'historiaLonga'), false);
    const perfil = await (await request('/profile?usuario=' + outro, dono)).json();
    assert.equal(perfil.user._id, dono); assert.deepEqual(perfil.visitados, ['pelourinho']);
    assert.equal((await request('/favoritos/farol', dono, { favoritado: true })).status, 200);
    assert.equal((await request('/favoritos/pelourinho', dono, { favoritado: false })).status, 200);
    assert.deepEqual(usuarios.get(dono).favoritos, ['farol']);
    assert.deepEqual(usuarios.get(outro).favoritos, ['farol']);
    assert.equal((await request('/favoritos/inexistente', dono, { favoritado: true })).status, 404);
    usuarios.get(dono).favoritos.push('ponto-removido');
    assert.equal((await request('/favoritos/ponto-removido', dono, { favoritado: false })).status, 200);
    assert.equal((await request('/favoritos/farol', dono, { favoritado: 'true' })).status, 400);
  } finally {
    await new Promise(resolve => server.close(resolve));
    User.findById = originais.find; User.exists = originais.exists; User.findByIdAndUpdate = originais.update; Roteiro.find = originais.roteiros; globalThis.fetch = originais.fetch;
  }
});
