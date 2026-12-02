import session from 'express-session';
import User from '../models/userModel.js';

export const login = async (req, res, next) => {
  try {
    const { email, password_hash } = req.body;
    const user = await User.findOne({ email });

    if (!user) throw new Error('Incorrect login data');

    const validPassword = await user.passwordIsValid(password_hash);

    if (!validPassword) throw new Error('Incorrect login data');

    req.session.userId = user._id;
    req.session.userEmail = user.email;
    req.session.userName = user.name;
    req.session.isLoggedIn = true;
    req.session.authVersion = user.authVersion || 0;

    await new Promise((resolve, reject) => {
      req.session.save((err) => {
        if (err) reject(err);
        else resolve();
      });
    });

    res.json({
      success: true,
      message: 'User logged in successfully',
      user: {
        id: user._id,
        name: user.name,
        avatarUrl: user.avatarUrl ?? null,
        email: user.email,
        favoritos: user.favoritos,
        interesses: user.interesses,
        roteiros: user.roteiros,
      },
      session: {
        isLoggedIn: true,
        sessionId: req.sessionID,
      },
    });
  } catch (err) {
    next(err);
  }
};

export const logout = async (req, res, next) => {
  try {
    await new Promise((resolve, reject) => {
      req.session.destroy((err) => {
        if (err) reject(new Error('Error logging out'));
        else resolve();
      });
    });

    res.clearCookie('app_turismo.sid');
    res.json({
      success: true,
      message: 'Logout successfully',
    });
  } catch (err) {
    next(err);
  }
};

export const checkAuth = async (req, res, next) => {
  try {
    if (req.session && req.session.isLoggedIn) {
      const user = await User.findById(req.session.userId).select('-password_hash');

      if (!user || (user.authVersion || 0) !== (req.session.authVersion || 0)) {
        req.session.isLoggedIn = false;
        return res.json({
          success: true,
          isLoggedIn: false,
          user: null,
        });
      }

      res.json({
        success: true,
        isLoggedIn: true,
        user: {
          id: user._id,
          name: user.name,
          avatarUrl: user.avatarUrl ?? null,
          email: user.email,
          favoritos: user.favoritos,
          interesses: user.interesses,
          roteiros: user.roteiros,
        },
      });
    } else {
      res.json({
        success: true,
        isLoggedIn: false,
        user: null,
      });
    }
  } catch (err) {
    next(err);
  }
};
