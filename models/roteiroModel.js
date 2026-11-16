import mongoose from 'mongoose';

// O plano é um snapshot versionado: mudanças posteriores na planilha não
// alteram horários, preços ou coordenadas de um roteiro já salvo.
const roteiroSchema = new mongoose.Schema({
  usuario: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  nome: { type: String, required: true, maxlength: 120, trim: true },
  plano: { type: mongoose.Schema.Types.Mixed, required: true },
  progresso: { type: mongoose.Schema.Types.Mixed, default: () => ({ dia: 0, parada: 0, status: 'pronto', chegouEm: null, concluidas: [], versao: 0 }) },
}, { timestamps: true });
roteiroSchema.index({ usuario: 1, createdAt: -1 });
export default mongoose.model('Roteiro', roteiroSchema);
