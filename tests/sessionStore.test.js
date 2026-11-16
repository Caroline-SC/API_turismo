import assert from 'node:assert/strict';
import { test } from 'node:test';
import MongoStore from 'connect-mongo';
import { EventEmitter } from 'node:events';
import { criarSessionStore } from '../config/sessionStore.js';

test('índice das sessões falha de forma controlada antes de criar o store', async () => {
  const original = MongoStore.create;
  let criado = false;
  MongoStore.create = () => { criado = true; return new EventEmitter(); };
  const erro = new Error('Client must be connected');
  const client = { db: () => ({ collection: () => ({ createIndex: async () => { throw erro; } }) }) };
  try { await assert.rejects(criarSessionStore(client), e => e === erro); assert.equal(criado, false); }
  finally { MongoStore.create = original; }
});
test('store só é criado após o índice TTL e não dispara outra criação assíncrona', async () => {
  const original = MongoStore.create;
  const eventos = [];
  const client = { db: () => ({ collection: () => ({ createIndex: async () => { eventos.push('indice'); } }) }) };
  MongoStore.create = options => { assert.equal(options.autoRemove, 'disabled'); assert.strictEqual(options.client, client); eventos.push('store'); return new EventEmitter(); };
  try { await criarSessionStore(client); assert.deepEqual(eventos, ['indice', 'store']); }
  finally { MongoStore.create = original; }
});
