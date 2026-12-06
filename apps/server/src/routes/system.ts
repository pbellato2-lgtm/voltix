import type { FastifyInstance } from 'fastify';
import {
  BOARD_CATALOG,
  CATALOG_CATEGORIES,
  CATEGORY_LABELS,
  COMPONENT_CATALOG,
  FIRMWARE_EXAMPLES,
  PROJECT_TEMPLATES,
  computeNetlist,
  getPart,
  searchParts,
  validateCircuit,
  type ComponentCategory,
} from '@voltix/core';
import { z } from 'zod';
import { toolchainStatus } from '../compile/service.js';
import { sendError } from '../types.js';

const componentSummary = (part: (typeof COMPONENT_CATALOG)[number]) => ({
  id: part.id,
  name: part.name,
  shortName: part.shortName ?? part.name,
  category: part.category,
  subcategory: part.subcategory,
  manufacturer: part.manufacturer,
  model: part.model,
  description: part.description,
  tags: part.tags,
  dimensions: part.dimensions,
  pinCount: part.pins.length,
  support: part.support,
  simulationModel: part.simulationModel,
  appearance: part.appearance,
});

export async function registerSystemRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/health', async () => {
    let db = 'ok';
    try {
      app.db.prepare('SELECT 1').get();
    } catch {
      db = 'error';
    }
    return {
      ok: db === 'ok',
      service: 'voltix-server',
      version: '0.1.0',
      time: new Date().toISOString(),
      database: db,
    };
  });

  app.get('/api/system/capabilities', async () => {
    const toolchain = toolchainStatus();
    const integrated = BOARD_CATALOG.filter((b) => b.supportTier === 'integrated');
    return {
      platform: {
        version: '0.1.0',
        format: 'voltix-project',
        formatVersion: 1,
        locale: 'pt-BR',
        solver: 'MNA DC com iteração de diodo (LED)',
        simulator: 'avr8js — ATmega328P @ 16 MHz',
      },
      toolchain,
      boards: {
        total: BOARD_CATALOG.length,
        integrated: integrated.map((b) => ({ id: b.id, name: b.name, fqbn: b.toolchain?.fqbn, pinout: b.pinoutStatus })),
        compilable: BOARD_CATALOG.filter((b) => b.supportTier === 'compilable').map((b) => b.id),
        cataloged: BOARD_CATALOG.filter((b) => b.supportTier === 'cataloged').length,
      },
      simulation: {
        available: true,
        engine: 'avr8js',
        mcu: 'ATmega328P',
        clockHz: 16_000_000,
        peripherals: ['GPIO', 'UART0', 'Timer0', 'Timer1', 'Timer2', 'ADC', 'TWI (stub)'],
        notEmulated: [
          'Dispositivos I²C reais (LCD/OLED via PCF8574 recebem stub sem resposta)',
          'SPI escravo',
          'USB serial do ATmega16U2 (a UART é emulada diretamente)',
          'Analógicos de precisão fora dos modelos documentados',
        ],
      },
      compile: {
        available: toolchain.ready,
        timeoutMs: app.config.compileTimeoutMs,
        isolation: toolchain.sandbox,
      },
      limits: {
        projectInstances: 300,
        projectWires: 1500,
        firmwareFileBytes: 262_144,
        compileTimeoutMs: app.config.compileTimeoutMs,
      },
    };
  });

  app.get('/api/catalog/categories', async () => ({
    categories: CATALOG_CATEGORIES.map((id) => ({
      id,
      label: CATEGORY_LABELS[id],
      count: COMPONENT_CATALOG.filter((c) => c.category === id).length,
    })),
  }));

  app.get('/api/catalog/components', async (request, reply) => {
    const query = z
      .object({
        q: z.string().max(100).optional(),
        category: z.string().max(40).optional(),
      })
      .safeParse(request.query);
    if (!query.success) return sendError(reply, 400, 'VALIDATION', 'Filtros inválidos.');
    const category = query.data.category as ComponentCategory | undefined;
    if (category && !CATALOG_CATEGORIES.includes(category)) {
      return sendError(reply, 400, 'UNKNOWN_CATEGORY', 'Categoria desconhecida.');
    }
    const parts = searchParts(query.data.q ?? '', category);
    return { components: parts.map(componentSummary), total: parts.length };
  });

  app.get<{ Params: { id: string } }>('/api/catalog/components/:id', async (request, reply) => {
    const part = getPart(request.params.id);
    if (!part) return sendError(reply, 404, 'NOT_FOUND', 'Componente não encontrado.');
    return { component: part };
  });

  app.get('/api/catalog/boards', async () => ({
    boards: BOARD_CATALOG.map((board) => ({
      id: board.id,
      name: board.name,
      family: board.family,
      revision: board.revision,
      description: board.description,
      manufacturer: board.manufacturer,
      supportTier: board.supportTier,
      pinoutStatus: board.pinoutStatus,
      spec: board.spec,
      toolchain: board.toolchain ?? null,
      support: board.support,
      pins: board.pins.map((p) => ({ id: p.id, label: p.label, role: p.role, functions: p.functions, group: p.group })),
      engineeringNotes: board.engineeringNotes ?? [],
      source: board.source,
    })),
  }));

  app.get('/api/catalog/templates', async () => ({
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

  app.get('/api/catalog/examples', async () => ({
    examples: FIRMWARE_EXAMPLES.map((e) => ({
      id: e.id,
      title: e.title,
      description: e.description,
      boards: e.boards,
      level: e.level,
      code: e.code,
      notes: e.notes ?? null,
    })),
  }));

  app.post('/api/circuits/validate', async (request, reply) => {
    const body = z.object({ circuit: z.unknown() }).safeParse(request.body);
    if (!body.success) return sendError(reply, 400, 'VALIDATION', 'Circuito inválido.');
    const circuit = body.data.circuit as import('@voltix/core').Circuit;
    if (!circuit || !Array.isArray(circuit.instances) || !Array.isArray(circuit.wires)) {
      return sendError(reply, 400, 'VALIDATION', 'O circuito precisa de instâncias e fios.');
    }
    if (circuit.instances.length > 300 || circuit.wires.length > 1500) {
      return sendError(reply, 422, 'TOO_LARGE', 'Circuito acima dos limites do servidor.');
    }
    const result = validateCircuit(circuit);
    const netlist = computeNetlist(circuit);
    return {
      issues: result.issues,
      counts: result.counts,
      nets: netlist.nets.map((n) => ({ id: n.id, name: n.name, labels: n.labels, pins: n.pins.length })),
    };
  });
}
