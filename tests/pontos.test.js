import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import pontosRouter from '../routes/pontosRoutes.js';

test('coordenadas da planilha chegam convertidas na busca HTTP', async () => {
  const fetchOriginal = globalThis.fetch;
  const linhas = [
    'id,nome,latitude,longitude',
    'agrupado,Farol agrupado,-12.971.800,-38.508.400',
    'inteiro,Farol inteiro,-12971800,-38508400',
    'decimal,Farol decimal,-12.9718,-38.5084',
    'virgula,Farol virgula,"-12,9718","-38,5084"',
    'vazio,Farol vazio,,',
    'invalido,Farol invalido,abc,-181',
    'zero,Farol zero,0,0',
    'limite,Farol limite,90,-180',
  ];
  globalThis.fetch = async () => ({ ok: true, text: async () => linhas.join('\n') });
  const app = express();
  app.use('/api/pontos', pontosRouter);
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/pontos`;
    const response = await fetchOriginal(`${base}/buscar?nome=faro`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.total, 8);
    assert.deepEqual(body.pontos.map(p => [p.latitude, p.longitude]), [
      [-12.9718, -38.5084], [-12.9718, -38.5084],
      [-12.9718, -38.5084], [-12.9718, -38.5084],
      [null, null], [null, null], [0, 0], [90, -180],
    ]);
    const detalhe = await (await fetchOriginal(`${base}/agrupado`)).json();
    assert.equal(detalhe.ponto.latitude, -12.9718);
    assert.equal(detalhe.ponto.longitude, -38.5084);
    const resumo = await (await fetchOriginal(`${base}?resumo=true`)).json();
    assert.equal(resumo.pontos[0].latitude, -12.9718);
    assert.equal(Object.hasOwn(resumo.pontos[0], 'historiaLonga'), false);
    const completo = await (await fetchOriginal(base)).json();
    assert.ok(Array.isArray(completo.pontos[0].historiaLonga));
  } finally {
    globalThis.fetch = fetchOriginal;
    await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  }
});
