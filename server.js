import 'dotenv/config.js';
import { connectDatabase } from './config/database.js';
import mongoose from 'mongoose';
import { setTimeout as esperar } from 'node:timers/promises';
import { criarGateway } from './config/startupGateway.js';
import { once } from 'node:events';

const PORT = process.env.PORT || 5000;

let aplicativo = null;
const encerramento = new AbortController();
const server = criarGateway({ obterApp: () => aplicativo, bancoPronto: () => mongoose.connection.readyState === 1 })
  .listen(5000, '0.0.0.0');

async function conectar() {
  while (!encerramento.signal.aborted) {
    try {
      await connectDatabase();
      if (encerramento.signal.aborted) return;
      const { criarApp } = await import('./App.js');
      if (encerramento.signal.aborted) return;
      const app = await criarApp();
      if (encerramento.signal.aborted) return;
      aplicativo = app;
      console.log('API pronta: banco conectado.');
      return;
    } catch (err) {
      if (encerramento.signal.aborted) return;
      const causas = [...(err.reason?.servers?.values() || [])].map(s => s.error?.message).filter(Boolean);
      const motivo = causas[0] || err.code || err.name;
      console.error('MongoDB indisponível: ' + motivo + '. Nova tentativa em 5 segundos.');
      await mongoose.disconnect().catch(() => {});
      try { await esperar(5000, undefined, { signal: encerramento.signal }); } catch { return; }
    }
  }
}
async function sair() {
  if (encerramento.signal.aborted) return;
  encerramento.abort();
  server.close();
  await mongoose.disconnect().catch(() => {});
}
process.on('SIGINT', sair);
process.on('SIGTERM', sair);
// Não abre banco/sessões se a porta já estiver ocupada.
try {
  await once(server, 'listening');
  console.log('API na porta 5000. Diagnóstico: http://localhost:5000/api/health');
  conectar();
} catch (err) {
  encerramento.abort();
  console.error(err.code === 'EADDRINUSE' ? 'A porta 5000 já está em uso. Encerre a outra instância antes de iniciar esta.' : err.message);
  process.exitCode = 1;
}
