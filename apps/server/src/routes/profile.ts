import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { loadLocalProfile, updateLocalProfile } from '../profile.js';
import { requireProfile, sendError } from '../types.js';

const patchSchema = z.object({
  name: z.string().trim().min(2, 'Informe um nome.').max(80).optional(),
  experience: z.enum(['beginner', 'advanced']).nullable().optional(),
  onboardingDone: z.boolean().optional(),
  theme: z.enum(['light', 'dark', 'system']).optional(),
  editorTheme: z.enum(['voltix-light', 'voltix-dark']).optional(),
  locale: z.string().min(2).max(20).optional(),
});

export async function registerProfileRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/profile', async (request, reply) => {
    const profile = requireProfile(request, reply);
    if (!profile) return;
    return { profile: loadLocalProfile(app.db) };
  });

  app.patch('/api/profile', async (request, reply) => {
    const profile = requireProfile(request, reply);
    if (!profile) return;
    const parsed = patchSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION', parsed.error.issues[0]?.message ?? 'Dados inválidos.');
    }
    return { profile: updateLocalProfile(app.db, parsed.data) };
  });
}
