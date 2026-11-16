import express from 'express';
import cors from 'cors';

export function criarGateway({ obterApp, bancoPronto }) {
  const gateway = express();
  gateway.use(cors({ origin: (process.env.FRONTEND_ORIGINS || 'http://localhost:3000,http://localhost:8081,http://127.0.0.1:8081').split(',').map(s => s.trim()), credentials: true, methods: ['GET', 'POST', 'PUT', 'DELETE'] }));
  gateway.get('/api/health', (req, res) => {
    const pronto = Boolean(obterApp()) && bancoPronto();
    res.status(pronto ? 200 : 503).json({ success: pronto, database: pronto ? 'connected' : 'unavailable' });
  });
  gateway.use((req, res, next) => {
    const app = obterApp();
    if (!app || !bancoPronto()) {
      res.set('Retry-After', '5');
      return res.status(503).json({ success: false, code: 'DATABASE_UNAVAILABLE', error: 'A API está online, mas não conseguiu conectar ao MongoDB. Verifique o acesso ao Atlas e a rede do computador. A reconexão será automática.' });
    }
    return app(req, res, next);
  });
  return gateway;
}
