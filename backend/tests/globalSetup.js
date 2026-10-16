import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'media');

/**
 * Levanta un MongoDB en memoria (mongodb-memory-server) para toda la corrida.
 * Si MONGODB_URI_TEST está definida (CI o un MongoDB propio), se usa esa en su lugar.
 */
export default async function setup({ provide }) {
  // Archivos de prueba: un "video" de 4 KB y una miniatura.
  await mkdir(path.join(FIXTURES, 'videos'), { recursive: true });
  await mkdir(path.join(FIXTURES, 'thumbs'), { recursive: true });
  const bytes = Buffer.alloc(4096, 0);
  for (let i = 0; i < bytes.length; i++) bytes[i] = i % 251;
  await writeFile(path.join(FIXTURES, 'videos', 'clip.mp4'), bytes);
  await writeFile(path.join(FIXTURES, 'thumbs', 'clip.jpg'), Buffer.from('jpg'));

  if (process.env.MONGODB_URI_TEST) {
    provide('mongoUri', process.env.MONGODB_URI_TEST);
    return undefined;
  }

  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const server = await MongoMemoryServer.create();
  provide('mongoUri', server.getUri());
  return async () => {
    await server.stop();
  };
}
