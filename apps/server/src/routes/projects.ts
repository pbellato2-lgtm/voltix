import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getBoard, PROJECT_TEMPLATES } from '@voltix/core';
import { ProjectsRepository } from '../projects/service.js';
import { AppError, requireProfile, sendError } from '../types.js';

const createSchema = z.object({
  name: z.string().trim().min(1, 'Informe um nome.').max(120),
  description: z.string().max(4000).optional(),
  boardId: z.string().min(1).max(120).default('arduino-uno-r3'),
  templateId: z.string().max(80).optional(),
});

const metaSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(4000).optional(),
  favorite: z.boolean().optional(),
  status: z.enum(['draft', 'active', 'archived']).optional(),
  visibility: z.enum(['private', 'unlisted', 'public']).optional(),
  folder: z.string().max(80).nullable().optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
});

const saveSchema = z.object({
  project: z.unknown(),
  baseVersion: z.number().int().min(1),
});

export async function registerProjectRoutes(app: FastifyInstance): Promise<void> {
  const repo = new ProjectsRepository(app.db);

  app.get('/api/projects', async (request, reply) => {
    const profile = requireProfile(request, reply);
    if (!profile) return;
    const query = z
      .object({
        filter: z.enum(['all', 'recent', 'favorites', 'archived', 'public']).default('recent'),
        q: z.string().max(100).optional(),
        sort: z.enum(['updated', 'created', 'name']).default('updated'),
        limit: z.coerce.number().int().min(1).max(200).default(60),
      })
      .safeParse(request.query);
    if (!query.success) return sendError(reply, 400, 'VALIDATION', 'Filtros inválidos.');
    const projects = repo.list(profile.id, query.data);
    return { projects };
  });

  app.get('/api/projects/templates', async () => ({
    templates: PROJECT_TEMPLATES.map((t) => ({
      id: t.id,
      name: t.name,
      description: t.description,
      boardId: t.boardId,
      level: t.level,
      minutes: t.minutes,
      isCircuitTemplate: t.isCircuitTemplate,
    })),
  }));

  app.post('/api/projects', async (request, reply) => {
    const profile = requireProfile(request, reply);
    if (!profile) return;
    const parsed = createSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, 'VALIDATION', parsed.error.issues[0]?.message ?? 'Dados inválidos.');
    if (!getBoard(parsed.data.boardId)) return sendError(reply, 400, 'UNKNOWN_BOARD', 'Placa desconhecida.');
    const project = repo.create(profile.id, parsed.data);
    return reply.code(201).send({ project });
  });

  app.get<{ Params: { id: string } }>('/api/projects/:id', async (request, reply) => {
    const profile = requireProfile(request, reply);
    if (!profile) return;
    const project = repo.get(request.params.id);
    if (!project) return sendError(reply, 404, 'NOT_FOUND', 'Projeto não encontrado.');
    const collaborator = repo.isCollaborator(project.id, profile.id);
    if (!repo.canRead(project, profile.id, collaborator)) {
      return sendError(reply, 403, 'FORBIDDEN', 'Você não tem acesso a este projeto.');
    }
    return {
      project,
      access: {
        owner: profile.id === project.ownerId,
        collaborator,
        readOnly: profile.id !== project.ownerId,
      },
    };
  });

  app.patch<{ Params: { id: string } }>('/api/projects/:id', async (request, reply) => {
    const profile = requireProfile(request, reply);
    if (!profile) return;
    const parsed = metaSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, 'VALIDATION', parsed.error.issues[0]?.message ?? 'Dados inválidos.');
    const project = repo.updateMeta(request.params.id, profile.id, parsed.data);
    return { project };
  });

  app.put<{ Params: { id: string } }>('/api/projects/:id/document', async (request, reply) => {
    const profile = requireProfile(request, reply);
    if (!profile) return;
    const parsed = saveSchema.safeParse(request.body);
    if (!parsed.success) return sendError(reply, 400, 'VALIDATION', 'Documento de salvamento inválido.');
    const project = repo.saveDocument(request.params.id, profile.id, parsed.data.project, parsed.data.baseVersion);
    return { project };
  });

  app.delete<{ Params: { id: string } }>('/api/projects/:id', async (request, reply) => {
    const profile = requireProfile(request, reply);
    if (!profile) return;
    repo.remove(request.params.id, profile.id);
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string } }>('/api/projects/:id/duplicate', async (request, reply) => {
    const profile = requireProfile(request, reply);
    if (!profile) return;
    const body = z.object({ name: z.string().max(120).optional() }).safeParse(request.body ?? {});
    if (!body.success) return sendError(reply, 400, 'VALIDATION', 'Dados inválidos.');
    const project = repo.duplicate(request.params.id, profile.id, body.data.name);
    return reply.code(201).send({ project });
  });

  app.get<{ Params: { id: string } }>('/api/projects/:id/export', async (request, reply) => {
    const profile = requireProfile(request, reply);
    if (!profile) return;
    const { filename, body } = repo.exportFile(request.params.id, profile.id);
    reply.header('content-disposition', `attachment; filename="${filename}"`);
    reply.type('application/json');
    return body;
  });

  app.post('/api/projects/import', async (request, reply) => {
    const profile = requireProfile(request, reply);
    if (!profile) return;
    const result = repo.importFile(profile.id, request.body);
    return reply.code(201).send(result);
  });

  app.get<{ Params: { id: string } }>('/api/projects/:id/versions', async (request, reply) => {
    const profile = requireProfile(request, reply);
    if (!profile) return;
    return { versions: repo.versions(request.params.id, profile.id) };
  });

  app.get<{ Params: { id: string; version: string } }>('/api/projects/:id/versions/:version', async (request, reply) => {
    const profile = requireProfile(request, reply);
    if (!profile) return;
    const version = Number(request.params.version);
    if (!Number.isInteger(version)) throw new AppError(400, 'VALIDATION', 'Versão inválida.');
    return { project: repo.version(request.params.id, profile.id, version) };
  });
}
