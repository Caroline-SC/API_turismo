import 'dotenv/config.js';
import mongoose from 'mongoose';
import { opcoesDNSMongo } from './mongoDns.js';

export const connectDatabase = async () => {
  try {
    await mongoose.connect(process.env.CONNECTIONSTRING, { ...opcoesDNSMongo(process.env.CONNECTIONSTRING), serverSelectionTimeoutMS: 12000, connectTimeoutMS: 10000 });
    console.log('Connection whit database established');

    if (!mongoose.connection.listenerCount('error')) mongoose.connection.on('error', (err) => {
      console.error('Error on MongoDB:', err);
    });
    if (!mongoose.connection.listenerCount('disconnected')) mongoose.connection.on('disconnected', () => {
      console.log('MongoDB disconected');
    });
  } catch (err) {
    // O servidor só deve iniciar depois que a conexão estiver pronta.
    throw err;
  }
};
