import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import fastifyStatic from '@fastify/static';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openDatabase } from './db/database.js';
import { config, ensureDirs } from './config.js';
import { registerProfileRoutes } from './routes/profile.js';
import { registerProjectRoutes } from './routes/projects.js';
import { registerCompileRoutes } from './routes/compile.js';
import { registerSystemRoutes } from './routes/system.js';
import { ProjectsRepository } from './projects/service.js';
import { SimulationHub } from './simulation/hub.js';
import { AppError, RateLimiter, sendError } from './types.js';
import { ensureLocalProfile } from './profile.js';
import type { DatabaseSync } from 'node:sqlite';

export interface BuildOptions {
  dbPath?: string;
  logger?: boolean;
}

export async function buildServer(options: BuildOptions = {}): Promise<FastifyInstance> {
  ensureDirs();
  const app = Fastify({
    logger:
      options.logger === false
        ? false
        : {
            level: process.env.LOG_LEVEL ?? 'info',
            transport: undefined,
          },
    bodyLimit: config.maxBodyBytes,
    trustProxy: true,
  });

  const db: DatabaseSync = openDatabase(options.dbPath ?? config.dbPath);
  app.decorate('db', db);
  app.decorate('config', config);
  const localProfile = ensureLocalProfile(db);

  const limiter = new RateLimiter();
  const cleanup = setInterval(() => limiter.cleanup(), 10 * 60 * 1000);
  cleanup.unref();

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      const allowed = [
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        `http://localhost:${config.port}`,
        `http://127.0.0.1:${config.port}`,
      ];
      if (allowed.includes(origin) || process.env.VOLTIX_ALLOWED_ORIGIN === origin) return cb(null, true);
      return cb(null, false);
    },
    credentials: false,
  });
  await app.register(websocket, { options: { maxPayload: 1_048_576 } });

  // Bancada local: todo request pertence ao perfil único, sem login.
  app.addHook('onRequest', async (request) => {
    request.profile = localProfile;
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.status).send({ error: { code: error.code, message: error.message, details: error.details } });
    }
    const statusCode = typeof (error as { statusCode?: unknown }).statusCode === 'number' ? (error as { statusCode: number }).statusCode : 500;
    if (statusCode >= 500) {
      request.log.error({ err: error }, 'Erro não tratado');
      return sendError(reply, statusCode, 'INTERNAL', 'Erro interno do servidor. O log contém os detalhes técnicos.');
    }
    if (statusCode === 413) return sendError(reply, 413, 'PAYLOAD_TOO_LARGE', 'Corpo da requisição acima de 4 MB.');
    return sendError(reply, statusCode, 'REQUEST_ERROR', error instanceof Error ? error.message : 'Requisição inválida.');
  });

  await registerProfileRoutes(app);
  await registerProjectRoutes(app);
  await registerCompileRoutes(app, limiter);
  await registerSystemRoutes(app);

  const projects = new ProjectsRepository(db);
  const hub = new SimulationHub(db);
  app.decorate('simulationHub', hub);

  app.get<{ Params: { id: string } }>('/api/projects/:id/sim', { websocket: true }, (socket, request) => {
    const project = projects.get(request.params.id);
    if (!project) {
      socket.close(4404, 'Projeto não encontrado.');
      return;
    }
    void hub.handle(socket, request, project);
  });

  app.addHook('onClose', async () => {
    clearInterval(cleanup);
    hub.closeAll();
    db.close();
  });

  if (fs.existsSync(config.webDist)) {
    await app.register(fastifyStatic, {
      root: config.webDist,
      prefix: '/',
      wildcard: false,
      cacheControl: true,
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) res.setHeader('cache-control', 'no-cache');
        if (/\.(woff2?|png|svg|jpg|webp)$/.test(filePath)) res.setHeader('cache-control', 'public, max-age=604800, immutable');
      },
    });
    app.setNotFoundHandler((request, reply) => {
      if (request.method !== 'GET' || request.url.startsWith('/api/')) {
        return sendError(reply, 404, 'NOT_FOUND', 'Rota não encontrada.');
      }
      return reply.sendFile('index.html');
    });
  } else {
    app.get('/', async () => ({
      service: 'voltix-server',
      message: 'API ativa. O frontend não foi compilado neste diretório; rode `npm run dev -w @voltix/web` ou `npm run build`.',
      api: '/api/health',
    }));
  }

  return app;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const app = await buildServer();
  const shutdown = async (signal: string) => {
    app.log.info(`Recebido ${signal}; encerrando.`);
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  try {
    await app.listen({ host: config.host, port: config.port });
    app.log.info(`VOLTIX em http://localhost:${config.port}`);
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}
