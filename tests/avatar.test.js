import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import sharp from 'sharp';
import User from '../models/userModel.js';
import { criarArmazenamentoAvatar } from '../services/avatarDrive.js';
import { criarRotasAvatar } from '../routes/avatarRoutes.js';

test('avatar é enviado para a pasta configurada e baixado via API sem tornar o arquivo público', async () => {
  const env = { GOOGLE_DRIVE_CLIENT_ID: 'cliente-teste', GOOGLE_DRIVE_CLIENT_SECRET: 'segredo-teste',
    GOOGLE_DRIVE_REFRESH_TOKEN: 'refresh-teste', GOOGLE_DRIVE_FOLDER_ID: 'pasta_teste_12345' };
  const id = 'foto_teste_drive_1234';
  const chamadas = [];
  const jpeg = await sharp({ create: { width: 650, height: 420, channels: 3, background: '#0097b2' } }).withMetadata().jpeg().toBuffer();
  const storage = criarArmazenamentoAvatar({ env, requisitar: async (url, opcoes) => {
    chamadas.push({ url, opcoes });
    if (url.endsWith('/token')) return Response.json({ access_token: 'token-de-teste', expires_in: 3600 });
    if (url.includes('/upload/')) return Response.json({ id });
    return new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } });
  } });
  assert.equal(criarArmazenamentoAvatar({ env: {} }).configurado, false);
  await assert.rejects(criarArmazenamentoAvatar({ env: {} }).salvar(''), { status: 503 });
  await assert.rejects(storage.salvar('YWJj'), { status: 400 });
  const link = await storage.salvar(jpeg.toString('base64'));
  assert.equal(link, `https://drive.google.com/file/d/${id}/view`);
  const { opcoes } = chamadas[1];
  assert.match(opcoes.headers['Content-Type'], /^multipart\/related; boundary=/);
  assert.equal(opcoes.headers.Authorization, 'Bearer token-de-teste');
  assert.ok(opcoes.body.includes(Buffer.from(`"parents":["${env.GOOGLE_DRIVE_FOLDER_ID}"]`)));
  const imagemInicio = opcoes.body.indexOf(Buffer.from([255, 216, 255]));
  const imagemFim = opcoes.body.lastIndexOf(Buffer.from([255, 217])) + 2;
  const img = await sharp(opcoes.body.subarray(imagemInicio, imagemFim)).metadata();
  assert.equal(img.width, 512);
  assert.equal(img.exif, undefined);
  assert.deepEqual(await storage.ler(link), jpeg);
  assert.equal(chamadas.length, 3);
  await assert.rejects(storage.ler('https://example.test/avatar.jpg'), { status: 404 });
});

test('rota de avatar lê e grava apenas para o usuário da sessão e persiste só o link', async t => {
  const id = '507f1f77bcf86cd799439011';
  const link = 'https://drive.google.com/file/d/foto_teste_drive_1234/view';
  let avatarUrl = null;
  const consulta = () => ({ select: () => ({ lean: async () => ({ avatarUrl }) }) });
  t.mock.method(User, 'exists', async q => q._id === id);
  t.mock.method(User, 'findById', uid => { assert.equal(uid, id); return consulta(); });
  t.mock.method(User, 'findByIdAndUpdate', (uid, update) => {
    assert.equal(uid, id);
    assert.deepEqual(update, { $set: { avatarUrl: link } });
    avatarUrl = link;
    return consulta();
  });
  const storage = { configurado: true, salvar: async foto => { assert.equal(foto, 'dados-do-teste'); return link; },
    ler: async url => { assert.equal(url, link); return Buffer.from([255, 216]); } };
  const app = express();
  app.use((req, _res, next) => {
    if (req.headers['x-user']) req.session = { userId: req.headers['x-user'], isLoggedIn: true };
    next();
  });
  app.use('/avatar', criarRotasAvatar(storage));
  app.use((_err, _req, res, _next) => res.sendStatus(401));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const url = `http://127.0.0.1:${server.address().port}/avatar`;
  try {
    assert.equal((await fetch(url)).status, 401);
    const get = () => fetch(url, { headers: { 'x-user': id } });
    assert.equal((await (await get()).json()).imagem, null);
    const editar = await fetch(url, { method: 'PUT', headers: { 'x-user': id, 'Content-Type': 'application/json' },
      body: JSON.stringify({ foto: 'dados-do-teste', usuario: 'outro-usuario' }) });
    assert.equal((await editar.json()).avatarUrl, link);
    const lida = await get();
    assert.equal(lida.headers.get('cache-control'), 'private, no-store');
    assert.match((await lida.json()).imagem, /^data:image\/jpeg;base64,/);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
