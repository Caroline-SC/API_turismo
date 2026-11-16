import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { criarGateway } from '../config/startupGateway.js';

test('banco indisponível retorna 503 e reconexão libera API sem reiniciar HTTP', async () => {
  let app = null, pronto = false;
  const server = criarGateway({ obterApp: () => app, bancoPronto: () => pronto }).listen(0, '127.0.0.1');
  try {
    await new Promise(resolve => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    let r = await fetch(base + '/api/users/check');
    assert.equal(r.status, 503);
    assert.equal((await r.json()).code, 'DATABASE_UNAVAILABLE');
    assert.equal((await fetch(base + '/api/health')).status, 503);
    app = express(); app.get('/api/users/check', (req, res) => res.json({ success: true })); pronto = true;
    assert.equal((await fetch(base + '/api/users/check')).status, 200);
    r = await fetch(base + '/api/health', { headers: { Origin: 'http://localhost:8081' } });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('access-control-allow-origin'), 'http://localhost:8081');
    pronto = false;
    assert.equal((await fetch(base + '/api/users/check')).status, 503);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
