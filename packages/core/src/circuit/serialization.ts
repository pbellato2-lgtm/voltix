import { z } from 'zod';
import type { Project } from '../types.js';
import { getPart } from '../components/index.js';
import { getBoard } from '../boards/index.js';
import { PROJECT_FORMAT, PROJECT_FORMAT_VERSION } from '../types.js';

export const LIMITS = {
  maxInstances: 300,
  maxWires: 1500,
  maxFiles: 40,
  maxFileBytes: 256 * 1024,
  maxTotalFirmwareBytes: 1024 * 1024,
  maxNameChars: 120,
  maxDescriptionChars: 4000,
} as const;

const vec3 = z.object({
  x: z.number().finite().min(-5000).max(5000),
  y: z.number().finite().min(-5000).max(5000),
  z: z.number().finite().min(-5000).max(5000),
});

const rotation = z.object({
  x: z.number().finite().min(-3600).max(3600),
  y: z.number().finite().min(-3600).max(3600),
  z: z.number().finite().min(-3600).max(3600),
});

const pinRef = z.object({
  instanceId: z.string().min(1).max(80),
  pinId: z.string().min(1).max(80),
});

const instance = z.object({
  id: z.string().min(1).max(80),
  componentId: z.string().min(1).max(120),
  reference: z.string().min(1).max(40),
  position: vec3,
  rotation,
  properties: z.record(z.union([z.string(), z.number(), z.boolean()])),
  groupId: z.string().max(80).nullable().optional(),
  hidden: z.boolean().optional(),
});

const wire = z.object({
  id: z.string().min(1).max(80),
  from: pinRef,
  to: pinRef,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  waypoints: z.array(vec3).max(64).optional(),
  label: z.string().max(80).optional(),
});

const circuit = z.object({
  schemaVersion: z.literal(1),
  boardInstanceId: z.string().max(80).nullable(),
  instances: z.array(instance).max(LIMITS.maxInstances),
  wires: z.array(wire).max(LIMITS.maxWires),
});

export const FIRMWARE_FILE_EXTENSIONS = ['.ino', '.h', '.hpp', '.c', '.cpp', '.S', '.txt', '.json'] as const;

export function isSafeFirmwarePath(path: string): boolean {
  if (!path || path.length > 160) return false;
  if (path.startsWith('/') || path.startsWith('\\') || path.includes('\\')) return false;
  if (path.includes('\0') || path.split('/').some((seg) => seg === '..' || seg === '' || seg === '.')) return false;
  if (!/^[A-Za-z0-9._\-/]+$/.test(path)) return false;
  const lower = path.toLowerCase();
  if (!FIRMWARE_FILE_EXTENSIONS.some((ext) => lower.endsWith(ext.toLowerCase()))) return false;
  return true;
}

const firmwareFile = z.object({
  path: z.string().min(1).max(160).refine(isSafeFirmwarePath, { message: 'Caminho de arquivo não permitido.' }),
  content: z.string().max(LIMITS.maxFileBytes, { message: 'Arquivo de firmware muito grande.' }),
});

const firmware = z
  .object({
    entryFile: z.string().min(1).max(160),
    files: z.array(firmwareFile).min(1).max(LIMITS.maxFiles),
    libraries: z.array(z.object({ name: z.string().min(1).max(80), version: z.string().max(40).optional() })).max(20).default([]),
  })
  .superRefine((value, ctx) => {
    const paths = new Set<string>();
    let total = 0;
    for (const file of value.files) {
      if (paths.has(file.path)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['files'], message: `Arquivo duplicado: ${file.path}` });
      }
      paths.add(file.path);
      total += new TextEncoder().encode(file.content).length;
    }
    if (total > LIMITS.maxTotalFirmwareBytes) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['files'], message: 'O projeto de firmware excede o limite total de 1 MB.' });
    }
    if (!paths.has(value.entryFile)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['entryFile'], message: 'O arquivo de entrada não existe na lista de arquivos.' });
    } else if (!value.entryFile.toLowerCase().endsWith('.ino')) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['entryFile'], message: 'O arquivo de entrada deve ser um esboço .ino.' });
    }
  });

const simulation = z.object({
  speed: z.number().min(0.1).max(8),
  serialBaud: z.number().int().min(300).max(2_000_000),
  captureDigital: z.boolean(),
  maxStepsPerTick: z.number().int().min(1000).max(2_000_000),
});

const layout = z.object({
  leftWidth: z.number().min(200).max(520),
  rightWidth: z.number().min(220).max(520),
  bottomHeight: z.number().min(120).max(600),
  leftCollapsed: z.boolean(),
  rightCollapsed: z.boolean(),
  bottomCollapsed: z.boolean(),
  view: z.enum(['3d', 'code', 'netlist']),
  bottomTab: z.enum(['console', 'serial', 'bluetooth', 'scope', 'logic', 'problems']),
});

export const projectSchema = z.object({
  id: z.string().min(1).max(80),
  ownerId: z.string().min(1).max(80),
  name: z.string().min(1).max(LIMITS.maxNameChars),
  description: z.string().max(LIMITS.maxDescriptionChars),
  boardId: z.string().min(1).max(120),
  visibility: z.enum(['private', 'unlisted', 'public']),
  status: z.enum(['draft', 'active', 'archived']),
  favorite: z.boolean(),
  circuit,
  firmware,
  simulation,
  layout,
  tags: z.array(z.string().max(40)).max(20),
  folder: z.string().max(80).nullable(),
  version: z.number().int().min(1).max(1_000_000),
  createdAt: z.string().max(40),
  updatedAt: z.string().max(40),
});

export const projectFileSchema = z.object({
  format: z.literal(PROJECT_FORMAT),
  formatVersion: z.literal(PROJECT_FORMAT_VERSION),
  exportedAt: z.string().max(40),
  project: projectSchema,
});

export interface ImportValidation {
  ok: boolean;
  errors: string[];
  project?: Project;
  warnings: string[];
}

export function validateImportedProject(raw: unknown): ImportValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const parsed = projectFileSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).slice(0, 20),
      warnings,
    };
  }
  const project = parsed.data.project as Project;

  const board = getBoard(project.boardId);
  if (!board) errors.push(`Placa desconhecida: ${project.boardId}`);
  if (!board?.support.logical) warnings.push('A placa importada não possui perfil lógico/simulação no VOLTIX.');

  const instanceIds = new Set<string>();
  const references = new Set<string>();
  for (const inst of project.circuit.instances) {
    if (instanceIds.has(inst.id)) errors.push(`Instância duplicada: ${inst.id}`);
    instanceIds.add(inst.id);
    if (references.has(inst.reference)) warnings.push(`Referência duplicada: ${inst.reference}`);
    references.add(inst.reference);
    const part = getPart(inst.componentId);
    if (!part) {
      errors.push(`Componente desconhecido: ${inst.componentId}`);
      continue;
    }
    for (const key of Object.keys(inst.properties)) {
      if (!part.properties.some((p) => p.id === key) && key !== 'pressed') {
        warnings.push(`${inst.reference}: propriedade desconhecida ignorada (${key}).`);
      }
    }
  }

  if (project.circuit.boardInstanceId) {
    const boardInstance = project.circuit.instances.find((i) => i.id === project.circuit.boardInstanceId);
    if (!boardInstance) {
      errors.push('A instância da placa não existe no circuito.');
    } else if (boardInstance.componentId !== project.boardId) {
      errors.push('A instância da placa não corresponde ao boardId do projeto.');
    }
  } else {
    errors.push('O circuito importado não referencia uma instância de placa.');
  }

  const wirePairs = new Set<string>();
  for (const w of project.circuit.wires) {
    const a = project.circuit.instances.find((i) => i.id === w.from.instanceId);
    const b = project.circuit.instances.find((i) => i.id === w.to.instanceId);
    if (!a || !b) {
      errors.push(`Fio ${w.id} referencia instância inexistente.`);
      continue;
    }
    if (w.from.instanceId === w.to.instanceId && w.from.pinId === w.to.pinId) {
      errors.push(`Fio ${w.id} conecta um pino a ele mesmo.`);
    }
    const partA = getPart(a.componentId);
    const partB = getPart(b.componentId);
    if (!partA?.pins.some((p) => p.id === w.from.pinId)) errors.push(`Fio ${w.id}: pino de origem inexistente.`);
    if (!partB?.pins.some((p) => p.id === w.to.pinId)) errors.push(`Fio ${w.id}: pino de destino inexistente.`);
    const sig = [w.from.instanceId + ':' + w.from.pinId, w.to.instanceId + ':' + w.to.pinId].sort().join('|');
    if (wirePairs.has(sig)) errors.push(`Fio duplicado entre os mesmos pinos: ${w.id}.`);
    wirePairs.add(sig);
  }

  if (!project.name.trim()) errors.push('O projeto precisa de um nome.');
  if (project.circuit.instances.length > LIMITS.maxInstances) errors.push('Número de componentes acima do limite.');

  return { ok: errors.length === 0, errors, warnings, project: errors.length === 0 ? project : undefined };
}

export function exportProjectFile(project: Project) {
  return {
    format: PROJECT_FORMAT,
    formatVersion: PROJECT_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    project,
  };
}
