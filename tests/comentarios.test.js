import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import mongoose from 'mongoose';
import sharp from 'sharp';
import router from '../routes/comentariosRoutes.js';
import Comentario from '../models/comentarioModel.js';
import User from '../models/userModel.js';

test('HTTP: leitura livre, texto obrigatório, fotos e dica opcionais e curtidas por conta', async t => {
  const autor = '507f1f77bcf86cd799439011', visitante = '507f1f77bcf86cd799439012';
  const registros = [];
  t.mock.method(User, 'exists', async () => true);
  t.mock.method(User, 'findById', id => ({ select: () => ({ lean: async () => ({ _id: id, name: 'Pessoa visitante' }) }) }));
  t.mock.method(Comentario, 'create', async dados => {
    const comentario = new Comentario(dados);
    await comentario.validate();
    comentario.createdAt = new Date(1_000_000 + registros.length);
    registros.push(comentario);
    return comentario;
  });
  t.mock.method(Comentario, 'aggregate', async ([match, sort, skip, limit, project]) => {
    assert.deepEqual(sort.$sort, { totalCurtidas: -1, createdAt: -1, _id: -1 });
    const uid = project.$project.curtido.$in?.[0];
    const ordenados = registros.filter(c => c.pontoId === match.$match.pontoId)
      .sort((a, b) => b.totalCurtidas - a.totalCurtidas || b.createdAt - a.createdAt);
    return ordenados.slice(skip.$skip, skip.$skip + limit.$limit).map(c => ({
      ...c.toObject(), curtido: c.curtidoPor.some(id => id.equals(uid)),
    }));
  });
  t.mock.method(Comentario, 'findOneAndUpdate', (filtro, pipeline, opcoes) => ({ lean: async () => {
    assert.deepEqual(opcoes.projection, { totalCurtidas: 1 });
    assert.deepEqual(pipeline[1].$set.totalCurtidas, { $size: '$curtidoPor' });
    const c = registros.find(x => x._id.equals(filtro._id) && x.pontoId === filtro.pontoId);
    if (!c) return null;
    const operacao = pipeline[0].$set.curtidoPor;
    const curtido = Boolean(operacao.$setUnion);
    const id = (operacao.$setUnion || operacao.$setDifference)[1][0];
    assert.ok(id instanceof mongoose.Types.ObjectId);
    const semId = c.curtidoPor.filter(uid => !uid.equals(id));
    c.curtidoPor = curtido ? [...semId, id] : semId;
    c.totalCurtidas = c.curtidoPor.length;
    return { totalCurtidas: c.totalCurtidas };
  } }));
  t.mock.method(Comentario, 'findOne', filtro => ({
    select: async () => registros.find(c => c._id.equals(filtro._id) && c.pontoId === filtro.pontoId),
  }));
  const fetchLocal = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    text: async () => 'id,nome\npelourinho,Pelourinho\nfarol,Farol\n',
  }));

  const app = express();
  app.use((req, _res, next) => {
    if (req.headers['x-test-user']) req.session = { isLoggedIn: true, userId: req.headers['x-test-user'] };
    next();
  });
  app.use('/pontos/:pontoId/comentarios', router);
  app.use((err, _req, res, _next) => res.status(err.status || (err.message === 'Unauthorized access' ? 401 : 500)).json({ error: err.message }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  try {
    const base = `http://127.0.0.1:${server.address().port}/pontos`;
    const url = '/pelourinho/comentarios';
    const req = (path, { usuario, body, method = 'POST' } = {}) => fetchLocal(base + path, {
      method: body ? method : 'GET',
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(usuario ? { 'x-test-user': usuario } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const publicar = body => req(url, { usuario: autor, body });
    assert.deepEqual((await (await req(url)).json()).comentarios, []);
    assert.equal((await req(url, { body: { texto: 'Visitante sem sessão' } })).status, 401);
    assert.equal((await publicar({ texto: '  ', dica: 'Dica avulsa' })).status, 400);
    assert.equal((await publicar({ texto: 'Foto inválida', fotos: ['YWJj'] })).status, 400);
    const imagem = await sharp({ create: { width: 1600, height: 900, channels: 3, background: '#17a2b8' } })
      .withMetadata().jpeg().toBuffer();
    const r1 = await publicar({ texto: '   Gostei da visita.  ', dica: ' Vá cedo. ', fotos: [imagem.toString('base64')] });
    assert.equal(r1.status, 201);
    const { comentario: primeiro } = await r1.json();
    assert.equal(primeiro.texto, 'Gostei da visita.');
    assert.equal(primeiro.dica, 'Vá cedo.');
    assert.equal(primeiro.totalFotos, 1);
    assert.equal('autor' in primeiro || 'fotos' in primeiro, false);
    const r2 = await publicar({ texto: 'Comentário só com texto.' });
    assert.equal(r2.status, 201);
    const { comentario: segundo } = await r2.json();
    const foto = await req(`${url}/${primeiro.id}/fotos/0`);
    assert.match(foto.headers.get('content-type'), /^image\/jpeg/);
    const metadados = await sharp(Buffer.from(await foto.arrayBuffer())).metadata();
    assert.equal(metadados.width, 1440);
    assert.equal(metadados.exif, undefined);
    assert.equal((await req(`/farol/comentarios/${primeiro.id}/fotos/0`)).status, 404);
    registros[1].fotosLinks = ['https://lh3.googleusercontent.com/d/arquivo_demo_abc'];
    const link = await fetchLocal(base + `${url}/${segundo.id}/fotos/0`, { redirect: 'manual' });
    assert.equal(link.status, 302);
    assert.equal(link.headers.get('location'), registros[1].fotosLinks[0]);
    registros[1].fotosLinks = ['https://example.test/arquivo'];
    assert.equal((await req(`${url}/${segundo.id}/fotos/0`)).status, 404);

    const curtida = (curtido, usuario) => req(`${url}/${primeiro.id}/curtida`, { usuario, body: { curtido }, method: 'PUT' });
    assert.equal((await curtida(true)).status, 401);
    assert.equal((await (await curtida(true, visitante)).json()).totalCurtidas, 1);
    assert.equal((await (await curtida(true, visitante)).json()).totalCurtidas, 1);
    const lista = async usuario => (await (await req(url, { usuario })).json()).comentarios;
    assert.deepEqual((await lista()).map(c => c.id), [primeiro.id, segundo.id]);
    assert.equal((await lista(visitante))[0].curtido, true);
    assert.equal((await lista(autor))[0].curtido, false);
    assert.equal((await (await curtida(false, visitante)).json()).totalCurtidas, 0);
    assert.deepEqual((await lista()).map(c => c.id), [segundo.id, primeiro.id]);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
