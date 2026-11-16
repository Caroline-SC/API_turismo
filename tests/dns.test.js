import assert from 'node:assert/strict';
import { test } from 'node:test';
import { criarLookup } from '../config/mongoDns.js';
test('lookup do Atlas atende contrato all/family e usa cache sem depender do DNS do Windows', async () => {
  let consultas = 0;
  const lookup = criarLookup({ resolve4: async () => { consultas++; return ['192.0.2.1']; } });
  const buscar = options => new Promise((resolve, reject) => lookup('teste.mongodb.net', options, (err, address, family) => err ? reject(err) : resolve({ address, family })));
  assert.deepEqual(await buscar({ all: true }), { address: [{ address: '192.0.2.1', family: 4 }], family: undefined });
  assert.deepEqual(await buscar({}), { address: '192.0.2.1', family: 4 });
  assert.equal(consultas, 1);
});
