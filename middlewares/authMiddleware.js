import User from '../models/userModel.js';
export const requireAuth = async (req, res, next) => {
  try {
    if (!req.session?.isLoggedIn || !req.session.userId) throw new Error('Unauthorized access');
    const versao = req.session.authVersion || 0;
    const filtro = versao === 0 ? { $or: [{ authVersion: 0 }, { authVersion: { $exists: false } }] } : { authVersion: versao };
    if (!await User.exists({ _id: req.session.userId, ...filtro })) {
      req.session.isLoggedIn = false;
      throw new Error('Unauthorized access');
    }
    next();
  } catch (erro) { next(erro); }
};

export const attachUser = async (req, res, next) => {
  try {
    if (req.session && req.session.userId) {
      const user = await User
        .findById(req.session.userId)
        .select('-password_hash');
      req.user = user;
    }
    next();
  } catch (error) {
    next(error);
  }
};
