import MongoStore from 'connect-mongo';

export async function criarSessionStore(client) {
  if (!client) throw new Error('MongoDB precisa estar conectado antes das sessões.');
  // Aguarda o índice: nenhuma criação de índice fica solta em segundo plano.
  await client.db().collection('sessions').createIndex({ expires: 1 }, { expireAfterSeconds: 0 });
  const store = MongoStore.create({ client, collectionName: 'sessions', ttl: 60 * 60 * 24 * 7, autoRemove: 'disabled' });
  // A remoção continua sendo feita pelo índice TTL acima, mantido pelo MongoDB.
  store.on('error', err => console.error('Erro no armazenamento das sessões:', err.message));
  return store;
}
