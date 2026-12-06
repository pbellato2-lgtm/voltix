import type { FastifyReply, FastifyRequest } from 'fastify';

/** Perfil local único da bancada. Não há contas nem autenticação. */
export interface Profile {
  id: string;
  name: string;
  role: 'user' | 'admin';
  experience: 'beginner' | 'advanced' | null;
  theme: 'light' | 'dark' | 'system';
  editorTheme: 'voltix-light' | 'voltix-dark';
  locale: string;
  onboardingDone: boolean;
  createdAt: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    profile?: Profile;
  }
  interface FastifyInstance {
    db: import('node:sqlite').DatabaseSync;
    config: typeof import('./config.js').config;
    simulationHub: import('./simulation/hub.js').SimulationHub;
  }
}

export function sendError(
  reply: FastifyReply,
  status: number,
  code: string,
  message: string,
  extra: Record<string, unknown> = {},
) {
  return reply.code(status).send({ error: { code, message, ...extra } });
}

/**
 * A bancada sempre tem um perfil local. O helper existe para deixar explícito
 * que rotas de escrita não são anônimas — elas pertencem à bancada.
 */
export function requireProfile(request: FastifyRequest, reply: FastifyReply): Profile | null {
  if (!request.profile) {
    sendError(reply, 500, 'PROFILE_UNAVAILABLE', 'Perfil local não inicializado.');
    return null;
  }
  return request.profile;
}

export class AppError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class RateLimiter {
  private buckets = new Map<string, number[]>();

  allow(key: string, limit: number, windowMs: number): boolean {
    const now = Date.now();
    const cutoff = now - windowMs;
    const hits = (this.buckets.get(key) ?? []).filter((at) => at > cutoff);
    if (hits.length >= limit) {
      this.buckets.set(key, hits);
      return false;
    }
    hits.push(now);
    this.buckets.set(key, hits);
    return true;
  }

  cleanup(): void {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const [key, hits] of this.buckets) {
      const kept = hits.filter((at) => at > cutoff);
      if (kept.length === 0) this.buckets.delete(key);
      else this.buckets.set(key, kept);
    }
  }
}
