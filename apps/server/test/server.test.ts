import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import WebSocket from 'ws';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'voltix-server-test-'));
process.env.VOLTIX_DATA_DIR = dataDir;
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';

const { buildServer } = await import('../src/index.js');

let app: FastifyInstance;
let projectId = '';

interface JsonResponse {
  statusCode: number;
  json: <T = any>() => T;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

function jsonHeaders() {
  return { 'content-type': 'application/json' };
}

beforeAll(async () => {
  app = await buildServer({ dbPath: path.join(dataDir, 'test.db'), logger: false });
  await app.listen({ host: '127.0.0.1', port: 0 });
});

afterAll(async () => {
  await app.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('servidor VOLTIX', () => {
  it('expõe saúde e capacidades reais do toolchain', async () => {
    const health = (await app.inject({ method: 'GET', url: '/api/health' })) as unknown as JsonResponse;
    expect(health.statusCode).toBe(200);
    expect(health.json().ok).toBe(true);

    const caps = (await app.inject({ method: 'GET', url: '/api/system/capabilities' })) as unknown as JsonResponse;
    const body = caps.json();
    expect(body.simulation.engine).toBe('avr8js');
    expect(body.boards.total).toBeGreaterThan(15);
    expect(body.boards.integrated.map((b: { id: string }) => b.id)).toContain('arduino-uno-r3');
    expect(typeof body.toolchain.core.installed).toBe('boolean');
  });

  it('abre a bancada local sem login e persiste o perfil único', async () => {
    const initial = (await app.inject({ method: 'GET', url: '/api/profile' })) as unknown as JsonResponse;
    expect(initial.statusCode).toBe(200);
    expect(initial.json().profile.id).toBe('local-bench');
    expect(initial.json().profile.onboardingDone).toBe(true);

    const updated = (await app.inject({
      method: 'PATCH',
      url: '/api/profile',
      headers: jsonHeaders(),
      payload: { name: 'Oficina de teste', experience: 'advanced' },
    })) as unknown as JsonResponse;
    expect(updated.statusCode).toBe(200);
    expect(updated.json().profile.name).toBe('Oficina de teste');
    expect(updated.json().profile.experience).toBe('advanced');

    const reread = (await app.inject({ method: 'GET', url: '/api/profile' })) as unknown as JsonResponse;
    expect(reread.json().profile.name).toBe('Oficina de teste');

    const legacy = (await app.inject({ method: 'GET', url: '/api/auth/me' })) as unknown as JsonResponse;
    expect(legacy.statusCode).toBe(404);
  });

  it('cria projeto a partir do modelo com circuito e firmware reais', async () => {
    const created = (await app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: jsonHeaders(),
      payload: { name: 'LED de teste', boardId: 'arduino-uno-r3', templateId: 'led-externo' },
    })) as unknown as JsonResponse;
    expect(created.statusCode).toBe(201);
    const project = created.json().project;
    projectId = project.id;
    expect(project.circuit.instances.some((i: { componentId: string }) => i.componentId === 'led-5mm')).toBe(true);
    expect(project.circuit.wires.length).toBeGreaterThanOrEqual(4);
    expect(project.firmware.files[0].content).toContain('digitalWrite');

    const list = (await app.inject({ method: 'GET', url: '/api/projects?filter=all' })) as unknown as JsonResponse;
    expect(list.json().projects).toHaveLength(1);
    expect(list.json().projects[0].componentCount).toBeGreaterThan(2);
  });

  it('valida circuito e detecta curto entre 5V e GND', async () => {
    const projectResponse = (await app.inject({
      method: 'GET',
      url: `/api/projects/${projectId}`,
      headers: {},
    })) as unknown as JsonResponse;
    const project = projectResponse.json().project;
    const board = project.circuit.instances.find((i: { id: string }) => i.id === project.circuit.boardInstanceId);

    const shorted = structuredClone(project.circuit);
    shorted.wires.push({
      id: 'short-1',
      from: { instanceId: board.id, pinId: '5V' },
      to: { instanceId: board.id, pinId: 'GND_D' },
      color: '#ff0000',
    });
    const validation = (await app.inject({
      method: 'POST',
      url: '/api/circuits/validate',
      headers: jsonHeaders(),
      payload: { circuit: shorted },
    })) as unknown as JsonResponse;
    expect(validation.statusCode).toBe(200);
    const issues = validation.json().issues as Array<{ code: string; severity: string }>;
    expect(issues.some((i) => i.code === 'POWER_SHORT' && i.severity === 'error')).toBe(true);
  });

  it('bloqueia salvamento com versão desatualizada e aceita a versão correta', async () => {
    const current = (await app.inject({ method: 'GET', url: `/api/projects/${projectId}` })) as unknown as JsonResponse;
    const project = current.json().project;

    const conflict = (await app.inject({
      method: 'PUT',
      url: `/api/projects/${projectId}/document`,
      headers: jsonHeaders(),
      payload: { project: { ...project, description: 'edição concorrente' }, baseVersion: project.version + 3 },
    })) as unknown as JsonResponse;
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().error.code).toBe('VERSION_CONFLICT');

    const saved = (await app.inject({
      method: 'PUT',
      url: `/api/projects/${projectId}/document`,
      headers: jsonHeaders(),
      payload: { project: { ...project, description: 'documento salvo' }, baseVersion: project.version },
    })) as unknown as JsonResponse;
    expect(saved.statusCode).toBe(200);
    expect(saved.json().project.version).toBe(project.version + 1);
    expect(saved.json().project.description).toBe('documento salvo');

    const versions = (await app.inject({
      method: 'GET',
      url: `/api/projects/${projectId}/versions`,
      headers: {},
    })) as unknown as JsonResponse;
    expect(versions.json().versions.length).toBeGreaterThanOrEqual(1);
  });

  it('exporta .voltix, reimporta como cópia e preserva o circuito', async () => {
    const exported = (await app.inject({
      method: 'GET',
      url: `/api/projects/${projectId}/export`,
      headers: {},
    })) as unknown as JsonResponse;
    expect(exported.statusCode).toBe(200);
    const file = JSON.parse(exported.body);
    expect(file.format).toBe('voltix-project');
    expect(file.formatVersion).toBe(1);

    const imported = (await app.inject({
      method: 'POST',
      url: '/api/projects/import',
      headers: jsonHeaders(),
      payload: file,
    })) as unknown as JsonResponse;
    expect(imported.statusCode).toBe(201);
    const copy = imported.json().project;
    expect(copy.id).not.toBe(projectId);
    expect(copy.circuit.wires.length).toBe(file.project.circuit.wires.length);
  });

  it('recusa importação de arquivo adulterado', async () => {
    const bad = (await app.inject({
      method: 'POST',
      url: '/api/projects/import',
      headers: jsonHeaders(),
      payload: { format: 'voltix-project', formatVersion: 1, project: { ...{} } },
    })) as unknown as JsonResponse;
    expect(bad.statusCode).toBe(422);
    expect(bad.json().error.code).toBe('IMPORT_REJECTED');
  });

  it('compila firmware real em sandbox e entrega o HEX', async () => {
    const capabilities = (await app.inject({ method: 'GET', url: '/api/system/capabilities' })) as unknown as JsonResponse;
    if (!capabilities.json().toolchain.ready) {
      console.warn('arduino-cli indisponível; teste de compilação real ignorado.');
      return;
    }
    const compiled = (await app.inject({
      method: 'POST',
      url: `/api/projects/${projectId}/compile`,
      headers: jsonHeaders(),
      payload: {},
    })) as unknown as JsonResponse;
    const result = compiled.json();
    expect(compiled.statusCode).toBe(200);
    expect(result.status).toBe('success');
    expect(result.artifact.available).toBe(true);
    expect(result.stats.programBytes).toBeGreaterThan(500);
    expect(result.isolation).toMatch(/bubblewrap|processo local/);

    const artifact = await app.inject({
      method: 'GET',
      url: result.artifact.url,
      headers: {},
    });
    expect(artifact.statusCode).toBe(200);
    expect(artifact.body.startsWith(':')).toBe(true);
    expect(artifact.body).toContain(':00000001FF');
  }, 120_000);

  it('explica com honestidade por que uma placa catalogada não compila', async () => {
    const created = (await app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: jsonHeaders(),
      payload: { name: 'Mega sem suporte', boardId: 'arduino-mega-2560' },
    })) as unknown as JsonResponse;
    const id = created.json().project.id;
    const compiled = (await app.inject({
      method: 'POST',
      url: `/api/projects/${id}/compile`,
      headers: jsonHeaders(),
      payload: {},
    })) as unknown as JsonResponse;
    expect(compiled.statusCode).toBe(422);
    expect(compiled.json().error.code).toBe('COMPILE_UNSUPPORTED');
    expect(compiled.json().error.message).toContain('não possui compilação integrada');
  });

  it('executa o firmware compilado via WebSocket e devolve serial real', async () => {
    const runs = (await app.inject({
      method: 'GET',
      url: `/api/projects/${projectId}/compile-runs`,
      headers: {},
    })) as unknown as JsonResponse;
    const run = runs.json().runs.find((r: { status: string }) => r.status === 'success');
    if (!run) {
      console.warn('Sem compilação bem-sucedida; teste de WebSocket ignorado.');
      return;
    }

    const serial: string[] = [];
    const states: string[] = [];
    const address = app.server.address();
    if (!address || typeof address === 'string') throw new Error('Servidor sem porta TCP.');
    const ws = new WebSocket(`ws://127.0.0.1:${address.port}/api/projects/${projectId}/sim`, {
      headers: {},
    });
    const ready = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Simulação não emitiu serial em 12 s.')), 12_000);
      ws.on('message', (data: Buffer) => {
        const event = JSON.parse(data.toString()) as { type: string; state?: string; text?: string; message?: string };
        if (event.type === 'state' && event.state) states.push(event.state);
        if (event.type === 'serial' && event.text) {
          serial.push(event.text);
          if (event.text.includes('LED ligado')) {
            clearTimeout(timer);
            resolve();
          }
        }
        if (event.type === 'error') {
          clearTimeout(timer);
          reject(new Error(event.message));
        }
      });
      ws.on('open', () => {
        ws.send(JSON.stringify({ type: 'start', runId: run.runId }));
      });
      ws.on('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    await ready;
    ws.send(JSON.stringify({ type: 'pause' }));
    ws.send(JSON.stringify({ type: 'stop' }));
    expect(serial.join('')).toContain('VOLTIX LED externo');
    expect(states).toContain('running');
    ws.close();
  }, 30_000);
});
