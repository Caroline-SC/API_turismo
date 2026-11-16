//userRoutes
import express from 'express';
import {createUser, getUser, updateUser, deleteUser, getFavoritosDetalhados, toggleFavorito, definirFavorito} from '../controllers/userController.js';
import {login, logout, checkAuth} from '../controllers/authController.js';
import {requireAuth, attachUser} from '../middlewares/authMiddleware.js';

const userRouter = express.Router();

userRouter.post('/register', createUser);
userRouter.get('/profile',requireAuth,getUser);
userRouter.put('/profile',requireAuth,updateUser);
userRouter.delete('/account',requireAuth,deleteUser);
userRouter.post('/login', login);
userRouter.post('/logout', requireAuth,logout);
userRouter.get('/check', attachUser,checkAuth);

userRouter.get('/check-auth', attachUser, checkAuth);
userRouter.post('/', createUser);

userRouter.use(requireAuth);

// Listar favoritos com nome, foto, bairro, etc.
userRouter.get('/favoritos', getFavoritosDetalhados);

// Favoritar ou desfavoritar pelo ID do ponto (ex: POST /api/users/favoritos/pelourinho)
userRouter.post('/favoritos/:pontoId', toggleFavorito);
userRouter.put('/favoritos/:pontoId', definirFavorito);



export default userRouter;
