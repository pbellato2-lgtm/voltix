import type { FastifyInstance } from 'fastify';
import fs from 'node:fs';
import { z } from 'zod';
import { CompileService, toolchainStatus } from '../compile/service.js';
import { ProjectsRepository } from '../projects/service.js';
import { RateLimiter, requireProfile, sendError } from '../types.js';

export async function registerCompileRoutes(app: FastifyInstance, limiter: RateLimiter): Promise<void> {
  const projects = new ProjectsRepository(app.db);
  const compile = new CompileService(app.db);

  app.get('/api/system/toolchain', async () => toolchainStatus());

  app.post<{ Params: { id: string } }>('/api/projects/:id/compile', async (request, reply) => {
    const profile = requireProfile(request, reply);
    if (!profile) return;
    if (!limiter.allow(`compile:${profile.id}`, 12, 5 * 60 * 1000)) {
      return sendError(reply, 429, 'RATE_LIMITED', 'Limite de compilações atingido. Aguarde alguns minutos.');
    }
    const project = projects.get(request.params.id);
    if (!project) return sendError(reply, 404, 'NOT_FOUND', 'Projeto não encontrado.');
    if (project.ownerId !== profile.id) return sendError(reply, 403, 'FORBIDDEN', 'Somente o dono pode compilar este projeto.');
    const body = z.object({ expectedVersion: z.number().int().optional() }).safeParse(request.body ?? {});
    if (!body.success) return sendError(reply, 400, 'VALIDATION', 'Corpo inválido.');
    if (body.data.expectedVersion !== undefined && body.data.expectedVersion !== project.version) {
      return sendError(reply, 409, 'VERSION_CONFLICT', 'Salve o projeto antes de compilar: a versão no servidor é diferente.');
    }
    const result = await compile.compile(project, profile.id);
    return result;
  });

  app.get<{ Params: { id: string } }>('/api/projects/:id/compile-runs', async (request, reply) => {
    const profile = requireProfile(request, reply);
    if (!profile) return;
    const project = projects.get(request.params.id);
    if (!project) return sendError(reply, 404, 'NOT_FOUND', 'Projeto não encontrado.');
    if (project.ownerId !== profile.id) return sendError(reply, 403, 'FORBIDDEN', 'Sem acesso ao histórico de compilação.');
    return { runs: compile.listRuns(project.id, profile.id, 20) };
  });

  app.get<{ Params: { runId: string } }>('/api/compile/runs/:runId/artifact', async (request, reply) => {
    const profile = requireProfile(request, reply);
    if (!profile) return;
    const artifact = compile.artifact(request.params.runId, profile.id);
    reply.header('content-type', 'text/plain; charset=utf-8');
    reply.header('content-disposition', `attachment; filename="${artifact.filename}"`);
    reply.header('cache-control', 'no-store');
    return reply.send(fs.createReadStream(artifact.path));
  });
}
