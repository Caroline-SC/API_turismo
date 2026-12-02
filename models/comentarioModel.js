import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  pontoId: { type: String, required: true },
  autor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  autorNome: { type: String, required: true },
  texto: { type: String, trim: true, maxlength: 1000, required: true },
  dica: { type: String, trim: true, maxlength: 300, default: '' },
  fotos: { type: [Buffer], select: false },
  fotosLinks: { type: [String], default: undefined, select: false },
  totalFotos: { type: Number, default: 0 },
  curtidoPor: { type: [mongoose.Schema.Types.ObjectId], select: false },
  totalCurtidas: { type: Number, default: 0 },
}, { timestamps: true });

schema.index({ pontoId: 1, totalCurtidas: -1, createdAt: -1, _id: -1 });

export default mongoose.model('Comentario', schema);
