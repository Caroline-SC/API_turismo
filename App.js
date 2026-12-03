import express from 'express';
import { buscarRestaurantes } from './services/restaurantesService.js';
import userRouter from './routes/userRoutes.js';
import pontosRouter from './routes/pontosRoutes.js';
import roteiroRouter from './routes/roteiroRoutes.js';
import comentariosRouter from './routes/comentariosRoutes.js';
import { criarRotasAvatar } from './routes/avatarRoutes.js';
import { errorHandler, notFound } from './middlewares/errorHandler.js';
import session from 'express-session';
import { criarSessionStore } from './config/sessionStore.js';
import mongoose from 'mongoose';
import cors from 'cors';
import { randomBytes } from 'node:crypto';

//Configurations
export async function criarApp() {
const store = await criarSessionStore(mongoose.connection.getClient());
const app = express();
app.get('/api/health', (req, res) => res.json({ success: true, database: mongoose.connection.readyState === 1 ? 'connected' : 'unavailable' }));

app.use(cors({
  origin: (process.env.FRONTEND_ORIGINS || 'http://localhost:3000,http://localhost:8081,http://127.0.0.1:8081').split(',').map(url => url.trim()),
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  credentials: true 
}));


//Sessions and cookies
app.use(session({
  secret: process.env.SESSION_SECRET || randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized:false,
  store,
  cookie:{
    secure:false,
    httpOnly: true,
    maxAge: 1000* 60* 60 * 24 * 7,
    sameSite: 'lax'
  },
  name:'app_turismo.sid'
}));
  
//Routes
// Comentários usam um limite próprio por rota para o envio de fotos.
app.use('/api/pontos/:pontoId/comentarios', comentariosRouter);
app.use('/api/users/profile/avatar', criarRotasAvatar());
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use('/api/users',userRouter);
app.use('/api/pontos', pontosRouter);
app.get('/api/restaurantes', async (req, res) => res.json({ success: true, restaurantes: await buscarRestaurantes() }));
app.use('/api/roteiros', roteiroRouter);

//Errors
app.use(notFound);
app.use(errorHandler);

return app;
}
export default criarApp;
