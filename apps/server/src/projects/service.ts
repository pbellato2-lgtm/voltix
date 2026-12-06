import type { DatabaseSync } from 'node:sqlite';
import {
  PROJECT_TEMPLATES,
  createProject,
  exportProjectFile,
  getBoard,
  getPart,
  projectSchema,
  templateForBoard,
  validateImportedProject,
  type Circuit,
  type Project,
  type ProjectStatus,
  type ProjectVisibility,
} from '@voltix/core';
import { randomUUID } from 'node:crypto';
import { parseJson } from '../db/database.js';
import { AppError } from '../types.js';

interface ProjectRow {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  board_id: string;
  visibility: string;
  status: string;
  favorite: number;
  folder: string | null;
  tags: string;
  data: string;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  boardId: string;
  boardName: string;
  visibility: ProjectVisibility;
  status: ProjectStatus;
  favorite: boolean;
  folder: string | null;
  tags: string[];
  version: number;
  componentCount: number;
  wireCount: number;
  firmwareFiles: number;
  firmwareLines: number;
  ownerId: string;
  ownerName?: string;
  createdAt: string;
  updatedAt: string;
  lastCompile: { status: string; at: string } | null;
}

function asVisibility(value: string): ProjectVisibility {
  return value === 'public' || value === 'unlisted' ? value : 'private';
}

function asStatus(value: string): ProjectStatus {
  return value === 'active' || value === 'archived' ? value : 'draft';
}

export function rowToProject(row: ProjectRow): Project {
  const parsed = projectSchema.safeParse(parseJson<unknown>(row.data, null));
  if (!parsed.success) {
    throw new AppError(500, 'CORRUPT_PROJECT', 'O projeto armazenado está corrompido e não pôde ser lido.');
  }
  const project = parsed.data as Project;
  return {
    ...project,
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    description: row.description,
    boardId: row.board_id,
    visibility: asVisibility(row.visibility),
    status: asStatus(row.status),
    favorite: Boolean(row.favorite),
    folder: row.folder,
    tags: parseJson<string[]>(row.tags, []),
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function summaryFrom(row: ProjectRow, project: Project, ownerName?: string): ProjectSummary {
  const fw = project.firmware;
  const firmwareBytes = fw.files.reduce((sum, f) => sum + f.content.length, 0);
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    boardId: row.board_id,
    boardName: getBoard(row.board_id)?.name ?? row.board_id,
    visibility: asVisibility(row.visibility),
    status: asStatus(row.status),
    favorite: Boolean(row.favorite),
    folder: row.folder,
    tags: parseJson<string[]>(row.tags, []),
    version: row.version,
    componentCount: project.circuit.instances.length,
    wireCount: project.circuit.wires.length,
    firmwareFiles: fw.files.length,
    firmwareLines: Math.round(firmwareBytes / 32) || fw.files.reduce((n, f) => n + f.content.split('\n').length, 0),
    ownerId: row.owner_id,
    ownerName,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastCompile: null,
  };
}

export class ProjectsRepository {
  constructor(private db: DatabaseSync) {}

  list(ownerId: string, options: { filter?: string; query?: string; sort?: string; limit?: number }): ProjectSummary[] {
    const where: string[] = [];
    const params: Array<string | number> = [];
    if (options.filter === 'public') {
      where.push("p.visibility = 'public'");
    } else if (options.filter !== 'all') {
      where.push('p.owner_id = ?');
      params.push(ownerId);
      if (options.filter === 'favorites') where.push('p.favorite = 1');
      if (options.filter === 'archived') where.push("p.status = 'archived'");
      else where.push("p.status <> 'archived'");
    }
    if (options.query) {
      where.push('(LOWER(p.name) LIKE ? OR LOWER(p.description) LIKE ?)');
      const q = `%${options.query.toLowerCase()}%`;
      params.push(q, q);
    }
    const order =
      options.sort === 'name'
        ? 'LOWER(p.name) ASC'
        : options.sort === 'created'
          ? 'p.created_at DESC'
          : 'p.updated_at DESC';
    const limit = Math.min(200, Math.max(1, options.limit ?? 60));
    const rows = this.db
      .prepare(
        `SELECT p.*, u.name AS owner_name FROM projects p JOIN users u ON u.id = p.owner_id
         ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
         ORDER BY ${order} LIMIT ?`,
      )
      .all(...params, limit) as unknown as Array<ProjectRow & { owner_name: string }>;

    const lastCompiles = new Map<string, { status: string; at: string }>();
    for (const row of rows) {
      const run = this.db
        .prepare('SELECT status, created_at FROM compile_runs WHERE project_id = ? ORDER BY created_at DESC LIMIT 1')
        .get(row.id) as { status: string; created_at: string } | undefined;
      if (run) lastCompiles.set(row.id, { status: run.status, at: run.created_at });
    }

    return rows.map((row) => {
      const summary = summaryFrom(row, rowToProject(row), row.owner_name);
      summary.lastCompile = lastCompiles.get(row.id) ?? null;
      return summary;
    });
  }

  getRow(id: string): ProjectRow | undefined {
    return this.db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as ProjectRow | undefined;
  }

  get(id: string): Project | undefined {
    const row = this.getRow(id);
    return row ? rowToProject(row) : undefined;
  }

  canRead(project: Project, userId: string | undefined, collaborator: boolean): boolean {
    if (project.visibility === 'public') return true;
    if (!userId) return false;
    if (project.ownerId === userId) return true;
    return collaborator;
  }

  canWrite(project: Project, userId: string): boolean {
    return project.ownerId === userId;
  }

  isCollaborator(projectId: string, userId: string): boolean {
    const row = this.db
      .prepare('SELECT role FROM project_collaborators WHERE project_id = ? AND user_id = ?')
      .get(projectId, userId) as { role: string } | undefined;
    return Boolean(row);
  }

  create(
    ownerId: string,
    input: { name: string; description?: string; boardId: string; templateId?: string },
  ): Project {
    const board = getBoard(input.boardId);
    if (!board) throw new AppError(400, 'UNKNOWN_BOARD', 'Placa desconhecida.');
    const name = input.name.trim();
    if (!name) throw new AppError(400, 'VALIDATION', 'Informe um nome para o projeto.');

    let project: Project;
    if (input.templateId) {
      const template =
        templateForBoard(input.templateId, input.boardId as 'arduino-uno-r3' | 'arduino-nano') ??
        PROJECT_TEMPLATES.find((t) => t.id === input.templateId);
      if (!template) throw new AppError(400, 'UNKNOWN_TEMPLATE', 'Modelo de projeto desconhecido.');
      const built = template.build();
      project = createProject(ownerId, name, template.boardId);
      project.circuit = built.circuit;
      project.firmware = built.firmware;
      project.description = input.description?.trim() || template.description;
      project.status = 'active';
    } else {
      project = createProject(ownerId, name, input.boardId);
      project.description = input.description?.trim() ?? '';
    }
    project.createdAt = new Date().toISOString();
    project.updatedAt = project.createdAt;

    this.db
      .prepare(
        `INSERT INTO projects (id, owner_id, name, description, board_id, visibility, status, favorite, folder, tags, data, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        project.id,
        project.ownerId,
        project.name,
        project.description,
        project.boardId,
        project.visibility,
        project.status,
        project.favorite ? 1 : 0,
        project.folder,
        JSON.stringify(project.tags),
        JSON.stringify(project),
        project.version,
        project.createdAt,
        project.updatedAt,
      );
    return project;
  }

  updateMeta(
    id: string,
    ownerId: string,
    patch: {
      name?: string;
      description?: string;
      favorite?: boolean;
      status?: ProjectStatus;
      visibility?: ProjectVisibility;
      folder?: string | null;
      tags?: string[];
    },
  ): Project {
    const project = this.get(id);
    if (!project) throw new AppError(404, 'NOT_FOUND', 'Projeto não encontrado.');
    if (project.ownerId !== ownerId) throw new AppError(403, 'FORBIDDEN', 'Somente o dono pode alterar este projeto.');

    if (patch.name !== undefined) {
      const name = patch.name.trim();
      if (!name) throw new AppError(400, 'VALIDATION', 'O nome não pode ficar vazio.');
      project.name = name;
    }
    if (patch.description !== undefined) project.description = patch.description.slice(0, 4000);
    if (patch.favorite !== undefined) project.favorite = patch.favorite;
    if (patch.status !== undefined) project.status = patch.status;
    if (patch.visibility !== undefined) project.visibility = patch.visibility;
    if (patch.folder !== undefined) project.folder = patch.folder?.slice(0, 80) ?? null;
    if (patch.tags !== undefined) project.tags = patch.tags.slice(0, 20).map((t) => t.slice(0, 40));
    project.version += 1;
    project.updatedAt = new Date().toISOString();
    this.write(project);
    return project;
  }

  /** Salva o documento completo com verificação de versão (autosave otimista). */
  saveDocument(id: string, ownerId: string, incoming: unknown, baseVersion: number, layout?: unknown): Project {
    const current = this.get(id);
    if (!current) throw new AppError(404, 'NOT_FOUND', 'Projeto não encontrado.');
    if (current.ownerId !== ownerId) throw new AppError(403, 'FORBIDDEN', 'Somente o dono pode salvar este projeto.');
    if (current.version !== baseVersion) {
      throw new AppError(409, 'VERSION_CONFLICT', 'O projeto foi alterado em outra aba ou sessão.', {
        serverVersion: current.version,
        project: current,
      });
    }
    const parsed = projectSchema.safeParse(incoming);
    if (!parsed.success) {
      throw new AppError(422, 'INVALID_PROJECT', parsed.error.issues[0]?.message ?? 'Documento de projeto inválido.', {
        issues: parsed.error.issues.slice(0, 10).map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    const project = parsed.data as Project;
    if (project.id !== id) throw new AppError(422, 'ID_MISMATCH', 'O id do documento não corresponde ao projeto.');
    if (project.ownerId !== ownerId) throw new AppError(422, 'OWNER_MISMATCH', 'O dono do documento não confere.');
    if (!getPart(project.boardId) || getBoard(project.boardId)?.id !== project.boardId) {
      throw new AppError(422, 'UNKNOWN_BOARD', 'A placa do projeto não existe no catálogo.');
    }
    const boardInstance = project.circuit.instances.find((i) => i.id === project.circuit.boardInstanceId);
    if (!boardInstance || boardInstance.componentId !== project.boardId) {
      throw new AppError(422, 'BOARD_MISMATCH', 'O circuito não contém a instância da placa principal.');
    }

    // Guarda a versão anterior para histórico antes de sobrescrever.
    const previousRow = this.getRow(id);
    if (previousRow) {
      this.db
        .prepare('INSERT OR IGNORE INTO project_versions (project_id, version, data, created_at) VALUES (?, ?, ?, ?)')
        .run(id, previousRow.version, previousRow.data, previousRow.updated_at);
      this.db
        .prepare(
          `DELETE FROM project_versions WHERE project_id = ? AND id NOT IN (
             SELECT id FROM project_versions WHERE project_id = ? ORDER BY version DESC LIMIT 40
           )`,
        )
        .run(id, id);
    }

    project.version = baseVersion + 1;
    project.updatedAt = new Date().toISOString();
    if (layout) project.layout = project.layout;
    this.write(project);
    return project;
  }

  duplicate(id: string, ownerId: string, name?: string): Project {
    const original = this.get(id);
    if (!original) throw new AppError(404, 'NOT_FOUND', 'Projeto não encontrado.');
    if (original.ownerId !== ownerId && original.visibility !== 'public') {
      throw new AppError(403, 'FORBIDDEN', 'Você não pode duplicar este projeto.');
    }
    const now = new Date().toISOString();
    const copy: Project = {
      ...structuredClone(original),
      id: randomUUID(),
      ownerId,
      name: (name?.trim() || `${original.name} (cópia)`).slice(0, 120),
      visibility: 'private',
      favorite: false,
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    this.db
      .prepare(
        `INSERT INTO projects (id, owner_id, name, description, board_id, visibility, status, favorite, folder, tags, data, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        copy.id,
        copy.ownerId,
        copy.name,
        copy.description,
        copy.boardId,
        copy.visibility,
        copy.status,
        0,
        copy.folder,
        JSON.stringify(copy.tags),
        JSON.stringify(copy),
        1,
        now,
        now,
      );
    return copy;
  }

  remove(id: string, ownerId: string): void {
    const project = this.get(id);
    if (!project) throw new AppError(404, 'NOT_FOUND', 'Projeto não encontrado.');
    if (project.ownerId !== ownerId) throw new AppError(403, 'FORBIDDEN', 'Somente o dono pode excluir este projeto.');
    this.db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  }

  exportFile(id: string, userId: string): { filename: string; body: unknown } {
    const project = this.get(id);
    if (!project) throw new AppError(404, 'NOT_FOUND', 'Projeto não encontrado.');
    if (!this.canRead(project, userId, this.isCollaborator(id, userId))) {
      throw new AppError(403, 'FORBIDDEN', 'Projeto privado.');
    }
    const filename = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'projeto'}.voltix`;
    return { filename, body: exportProjectFile(project) };
  }

  importFile(ownerId: string, raw: unknown): { project: Project; warnings: string[] } {
    const validation = validateImportedProject(raw);
    if (!validation.ok || !validation.project) {
      throw new AppError(422, 'IMPORT_REJECTED', validation.errors[0] ?? 'Arquivo .voltix inválido.', {
        errors: validation.errors,
        warnings: validation.warnings,
      });
    }
    const now = new Date().toISOString();
    const project: Project = {
      ...validation.project,
      id: randomUUID(),
      ownerId,
      visibility: 'private',
      favorite: false,
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    this.db
      .prepare(
        `INSERT INTO projects (id, owner_id, name, description, board_id, visibility, status, favorite, folder, tags, data, version, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        project.id,
        project.ownerId,
        project.name,
        project.description,
        project.boardId,
        project.visibility,
        project.status,
        0,
        project.folder,
        JSON.stringify(project.tags),
        JSON.stringify(project),
        1,
        now,
        now,
      );
    return { project, warnings: validation.warnings };
  }

  versions(id: string, ownerId: string): Array<{ version: number; createdAt: string; name: string }> {
    const project = this.get(id);
    if (!project) throw new AppError(404, 'NOT_FOUND', 'Projeto não encontrado.');
    if (project.ownerId !== ownerId) throw new AppError(403, 'FORBIDDEN', 'Somente o dono vê o histórico.');
    const rows = this.db
      .prepare('SELECT version, data, created_at FROM project_versions WHERE project_id = ? ORDER BY version DESC LIMIT 40')
      .all(id) as Array<{ version: number; data: string; created_at: string }>;
    return rows.map((r) => ({
      version: r.version,
      createdAt: r.created_at,
      name: `Versão ${r.version}`,
    }));
  }

  version(id: string, ownerId: string, version: number): Project {
    const project = this.get(id);
    if (!project) throw new AppError(404, 'NOT_FOUND', 'Projeto não encontrado.');
    if (project.ownerId !== ownerId) throw new AppError(403, 'FORBIDDEN', 'Somente o dono vê o histórico.');
    const row = this.db
      .prepare('SELECT data FROM project_versions WHERE project_id = ? AND version = ?')
      .get(id, version) as { data: string } | undefined;
    if (!row) throw new AppError(404, 'VERSION_NOT_FOUND', 'Versão não encontrada.');
    const parsed = projectSchema.safeParse(parseJson<unknown>(row.data, null));
    if (!parsed.success) throw new AppError(500, 'CORRUPT_VERSION', 'A versão armazenada está corrompida.');
    return parsed.data as Project;
  }

  private write(project: Project): void {
    this.db
      .prepare(
        `UPDATE projects SET name = ?, description = ?, board_id = ?, visibility = ?, status = ?, favorite = ?,
           folder = ?, tags = ?, data = ?, version = ?, updated_at = ? WHERE id = ?`,
      )
      .run(
        project.name,
        project.description,
        project.boardId,
        project.visibility,
        project.status,
        project.favorite ? 1 : 0,
        project.folder,
        JSON.stringify(project.tags),
        JSON.stringify(project),
        project.version,
        project.updatedAt,
        project.id,
      );
  }
}

export function normalizeCircuit(circuit: Circuit): Circuit {
  return {
    ...circuit,
    instances: [...circuit.instances].sort((a, b) => a.reference.localeCompare(b.reference, 'pt-BR', { numeric: true })),
  };
}
