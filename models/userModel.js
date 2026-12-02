// nome, email, favoritos, interesses, roteiros
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import isValidEmail from '../utils/emailValidator.js';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [3, 'Name must have more than 3 characters'],
      maxlength: [50, 'Name must have less than 50 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      validate: {
        validator: function (email) {
          const result = isValidEmail(email);
          return result.isValid;
        },
        message: 'Invalid Email',
      },
    },
    password_hash: {
      type: String,
      required: true,
    },
    authVersion: { type: Number, default: 0 },
    avatarUrl: { type: String, default: null },
    favoritos: {
      type: [String], // TODO: alterar futuramente para o Schema/ObjectId do tipo específico
      default: [],
    },
    interesses: {
      type: [String],
      default: [],
    },
    roteiros: {
      type: [String], // TODO: alterar futuramente para o Schema/ObjectId de Roteiro
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: function (doc, ret) {
        delete ret.password_hash;
        delete ret.authVersion;
        // Redact legacy fields that may remain in older accounts after removal.
        delete ret.resetPasswordHash;
        delete ret.resetPasswordExpires;
        delete ret.resetPasswordRequestedAt;
        delete ret.resetPasswordAttempts;
        return ret;
      },
    },
  }
);

userSchema.pre('save', async function (next) {
  if (!this.isModified('password_hash')) return next();
  if (this.password_hash && this.password_hash.startsWith('$2')) return next();

  if (!this.password_hash) return next();

  try {
    this.password_hash = await bcrypt.hash(this.password_hash, 4);
    next();
  } catch (err) {
    next(err);
  }
});

userSchema.methods.passwordIsValid = async function (password) {
  return await bcrypt.compare(password, this.password_hash);
};

export default mongoose.model('User', userSchema);
