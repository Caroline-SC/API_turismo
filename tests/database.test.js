import assert from 'node:assert/strict';
import { test } from 'node:test';
import mongoose from 'mongoose';
import MongoStore from 'connect-mongo';
import session from 'express-session';
import { connectDatabase } from '../config/database.js';

test('falha de DNS é propagada para impedir a inicialização do servidor', async () => {
  const original = mongoose.connect;
  const erro = Object.assign(new Error('querySrv ETIMEOUT'), { code: 'ETIMEOUT' });
  mongoose.connect = async () => { throw erro; };
  try {
    await assert.rejects(connectDatabase(), err => err === erro);
  } finally {
    mongoose.connect = original;
  }
});

test('sessões reutilizam o cliente MongoDB existente', async () => {
  const originalCreate = MongoStore.create;
  const originalGetClient = mongoose.connection.getClient;
  const cliente = { db: () => ({ collection: () => ({ createIndex: async () => {} }) }) };
  let options;
  mongoose.connection.getClient = () => cliente;
  MongoStore.create = (value) => {
    options = value;
    return new session.MemoryStore();
  };
  try {
    const { criarApp } = await import('../App.js');
    const app = await criarApp();
    assert.equal(typeof app, 'function');
    assert.strictEqual(options.client, cliente);
    assert.equal(options.mongoUrl, undefined);
    assert.equal(options.autoRemove, 'disabled');
  } finally {
    MongoStore.create = originalCreate;
    mongoose.connection.getClient = originalGetClient;
  }
});
