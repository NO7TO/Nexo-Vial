import mongoose from 'mongoose';

// Solo se permiten filtros por campos definidos en los esquemas.
mongoose.set('strictQuery', true);

export async function connectDB(uri, logger) {
  mongoose.connection.on('disconnected', () => logger?.warn('MongoDB desconectado'));
  mongoose.connection.on('reconnected', () => logger?.info('MongoDB reconectado'));
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10_000,
    maxPoolSize: 20,
  });
  // Garantiza que existan los índices únicos antes de atender pedidos.
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  logger?.info(`MongoDB conectado (${mongoose.connection.name})`);
  return mongoose.connection;
}

export async function disconnectDB() {
  await mongoose.disconnect();
}

export function isDbConnected() {
  return mongoose.connection.readyState === 1;
}
