import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArrowRight,
  ArrowUpRight,
  Clock3,
  Copy,
  CircuitBoard,
  Cpu,
  Download,
  FileUp,
  FolderOpen,
  Heart,
  LayoutGrid,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react';
import type { BoardSummary, Capabilities, ProjectSummary, ProjectTemplateInfo } from '../lib/types';
import { api, ApiError, downloadFile } from '../lib/api';
import { useProfile } from '../state/profile';
import { useToast } from '../state/toast';
import { Modal, Spinner, SupportBadge } from '../components/ui';
import { relativeTime } from '../lib/format';

const FILTERS = [
  { id: 'recent', label: 'Recentes' },
  { id: 'all', label: 'Todos' },
  { id: 'favorites', label: 'Favoritos' },
  { id: 'archived', label: 'Arquivados' },
] as const;

function BoardThumb() {
  return (
    <svg viewBox="0 0 80 60" width="52" height="40" aria-hidden="true">
      <rect x="6" y="12" width="68" height="38" rx="4" fill="#136b45" />
      <rect x="6" y="12" width="68" height="38" rx="4" fill="none" stroke="#0a4a2f" />
      <rect x="44" y="4" width="20" height="14" rx="2" fill="#c8ccd2" stroke="#9aa0a8" />
      <g stroke="#2f9e6b" strokeWidth="1" fill="none" opacity="0.8">
        <path d="M14 24h16v10h14v10h16" />
        <path d="M14 40h10v-8h12" />
      </g>
      <rect x="34" y="28" width="18" height="12" rx="1.5" fill="#1b2330" />
      <circle cx="24" cy="22" r="2.6" fill="#ffcf5c">
        <animate attributeName="opacity" values="1;0.35;1" dur="2.6s" repeatCount="indefinite" />
      </circle>
      <g fill="#0a3b28" opacity="0.9">
        <rect x="10" y="7" width="3" height="5" />
        <rect x="16" y="7" width="3" height="5" />
        <rect x="22" y="7" width="3" height="5" />
        <rect x="63" y="7" width="3" height="5" />
        <rect x="69" y="7" width="3" height="5" />
        <rect x="75" y="7" width="3" height="5" />
      </g>
    </svg>
  );
}

function ProjectCard({
  project,
  onChanged,
  onDelete,
  onExport,
}: {
  project: ProjectSummary;
  onChanged: () => void;
  onDelete: (project: ProjectSummary) => void;
  onExport: (project: ProjectSummary) => void;
}) {
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (!menu) return;
    const close = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);

  const toggleFavorite = async () => {
    try {
      await api.patch(`/api/projects/${project.id}`, { favorite: !project.favorite });
      onChanged();
    } catch (error) {
      toast.error('Não foi possível favoritar', error instanceof Error ? error.message : undefined);
    }
  };

  const duplicate = async () => {
    try {
      const result = await api.post<{ project: { id: string } }>(`/api/projects/${project.id}/duplicate`, {});
      toast.success('Projeto duplicado.');
      navigate(`/lab/${result.project.id}`);
    } catch (error) {
      toast.error('Falha ao duplicar', error instanceof Error ? error.message : undefined);
    }
  };

  const toggleArchive = async () => {
    try {
      await api.patch(`/api/projects/${project.id}`, { status: project.status === 'archived' ? 'active' : 'archived' });
      toast.success(project.status === 'archived' ? 'Projeto restaurado.' : 'Projeto arquivado.');
      onChanged();
    } catch (error) {
      toast.error('Falha ao arquivar', error instanceof Error ? error.message : undefined);
    }
  };

  return (
    <div className="project-card">
      <div className="project-actions">
        <button className={`icon-btn favorite-btn ${project.favorite ? 'on' : ''}`} onClick={() => void toggleFavorite()} aria-label={project.favorite ? 'Remover dos favoritos' : 'Favoritar'} title="Favoritar">
          <Heart size={14} fill={project.favorite ? 'currentColor' : 'none'} />
        </button>
        <button className="icon-btn" onClick={() => setMenu((v) => !v)} aria-haspopup="menu" aria-expanded={menu} aria-label="Ações do projeto">
          <MoreHorizontal size={15} />
        </button>
        {menu ? (
          <div className="menu" style={{ top: 32, right: 0 }} role="menu" ref={menuRef}>
            <button onClick={() => navigate(`/lab/${project.id}`)} role="menuitem">
              <FolderOpen /> Abrir
            </button>
            <button onClick={() => void duplicate()} role="menuitem">
              <Copy /> Duplicar
            </button>
            <button onClick={() => onExport(project)} role="menuitem">
              <Download /> Exportar .voltix
            </button>
            <button onClick={() => void toggleArchive()} role="menuitem">
              <Archive /> {project.status === 'archived' ? 'Restaurar' : 'Arquivar'}
            </button>
            <div className="menu-sep" />
            <button onClick={() => onDelete(project)} role="menuitem" className="danger">
              <Trash2 /> Excluir
            </button>
          </div>
        ) : null}
      </div>
      <Link to={`/lab/${project.id}`} style={{ color: 'inherit', textDecoration: 'none', display: 'flex', flexDirection: 'column', flex: 1 }}>
        <div className="project-card-top">
          <div className="project-thumb">
            <BoardThumb />
          </div>
          <div style={{ minWidth: 0, paddingRight: 52 }}>
            <div className="project-title">{project.name}</div>
            <div className="project-sub">{project.boardName}</div>
          </div>
        </div>
        <p className="project-desc">{project.description || 'Sem descrição. Abra o laboratório para montar e programar.'}</p>
        <div className="project-meta">
          <span>{project.componentCount} peças</span>
          <span>·</span>
          <span>{project.wireCount} fios</span>
          <span style={{ marginLeft: 'auto' }}>{relativeTime(project.updatedAt)}</span>
        </div>
        {project.lastCompile ? (
          <div style={{ marginTop: 9 }}>
            <span className={`badge ${project.lastCompile.status === 'success' ? 'badge-success' : 'badge-danger'}`}>
              <Cpu size={10} /> {project.lastCompile.status === 'success' ? 'HEX gerado' : 'Falha de compilação'}
            </span>
          </div>
        ) : null}
      </Link>
    </div>
  );
}

function NewProjectModal({
  open,
  onClose,
  boards,
  capabilities,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  boards: BoardSummary[];
  capabilities: Capabilities | null;
  onCreated: (id: string) => void;
}) {
  const toast = useToast();
  const [name, setName] = useState('Meu primeiro circuito');
  const [boardId, setBoardId] = useState('arduino-uno-r3');
  const [templateId, setTemplateId] = useState<string>('led-externo');
  const [templates, setTemplates] = useState<ProjectTemplateInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    void api
      .get<{ templates: ProjectTemplateInfo[] }>('/api/catalog/templates')
      .then((data) => setTemplates(data.templates))
      .catch(() => setTemplates([]));
  }, [open]);

  const board = boards.find((b) => b.id === boardId);
  const integrated = board?.supportTier === 'integrated';
  const canTemplate = integrated;
  const availableTemplates = useMemo(() => {
    if (!canTemplate) return [];
    if (boardId === 'arduino-nano') return templates.filter((t) => t.id === 'blink-board');
    return templates;
  }, [templates, canTemplate, boardId]);

  useEffect(() => {
    if (!availableTemplates.some((t) => t.id === templateId)) {
      setTemplateId(availableTemplates[0]?.id ?? '');
    }
  }, [availableTemplates, templateId]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.post<{ project: { id: string } }>('/api/projects', {
        name: name.trim() || 'Projeto sem nome',
        boardId,
        templateId: templateId || undefined,
      });
      toast.success('Projeto criado.', 'Abrindo o laboratório.');
      onCreated(result.project.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Falha ao criar projeto.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Novo projeto"
      description="Escolha uma placa e um ponto de partida. A compilação só é habilitada para placas verificadas."
      size="lg"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" onClick={() => void submit()} disabled={busy || !board}>
            {busy ? <Spinner /> : <ArrowRight />} Criar projeto
          </button>
        </>
      }
    >
      {error ? <div className="auth-error">{error}</div> : null}
      <div className="field">
        <label htmlFor="project-name">Nome do projeto</label>
        <input id="project-name" className="input" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="project-board">Placa</label>
        <select id="project-board" className="select" value={boardId} onChange={(event) => setBoardId(event.target.value)}>
          {boards.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} — {b.supportTier === 'integrated' ? 'compila e simula' : b.supportTier === 'compilable' ? 'só compila' : 'apenas catálogo'}
            </option>
          ))}
        </select>
        {board ? (
          <div className="field-hint" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <SupportBadge tier={board.supportTier} />
            {!integrated ? (
              <span>
                Esta placa pode ser montada e documentada, mas o VOLTIX não afirma simulação nem compilação para ela.
              </span>
            ) : (
              <span>{board.spec.mcu} · {board.spec.clockHz / 1_000_000} MHz · {board.spec.flashBytes / 1024} KB flash</span>
            )}
          </div>
        ) : null}
      </div>
      {canTemplate ? (
        <div className="field">
          <span className="field-label">Ponto de partida</span>
          <div className="choice-grid">
            {availableTemplates.map((template) => (
              <button
                key={template.id}
                type="button"
                className={`choice-card ${templateId === template.id ? 'selected' : ''}`}
                onClick={() => setTemplateId(template.id)}
              >
                <span className="choice-icon">
                  {template.isCircuitTemplate ? <Zap size={15} /> : <Sparkles size={15} />}
                </span>
                <span style={{ minWidth: 0 }}>
                  <h3>{template.name}</h3>
                  <p>{template.description}</p>
                  <span className="badge" style={{ marginTop: 8 }}>
                    {template.level} · {template.minutes} min
                  </span>
                </span>
              </button>
            ))}
            <button type="button" className={`choice-card ${templateId === '' ? 'selected' : ''}`} onClick={() => setTemplateId('')}>
              <span className="choice-icon">
                <Plus size={15} />
              </span>
              <span>
                <h3>Bancada vazia</h3>
                <p>Só a placa, com firmware mínimo. Monte do zero.</p>
              </span>
            </button>
          </div>
        </div>
      ) : (
        <div className="notice warn">
          <Cpu size={15} />
          <div>
            Você pode montar e salvar o circuito com esta placa, mas o botão de compilar ficará desabilitado com uma explicação técnica. O catálogo
            não infla suporte: {capabilities ? capabilities.boards.cataloged : 18} placas estão nessa condição.
          </div>
        </div>
      )}
    </Modal>
  );
}

export function DashboardPage() {
  const { profile } = useProfile();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('recent');
  const [query, setQuery] = useState('');
  const [newOpen, setNewOpen] = useState(searchParams.get('new') === '1');
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);

  const load = useMemo(
    () => async () => {
      try {
        const data = await api.get<{ projects: ProjectSummary[] }>(`/api/projects${api.qs({ filter, q: query })}`);
        setProjects(data.projects);
      } catch (error) {
        toast.error('Não foi possível carregar os projetos', error instanceof Error ? error.message : undefined);
        setProjects([]);
      }
    },
    [filter, query, toast],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void api.get<{ boards: BoardSummary[] }>('/api/catalog/boards').then((data) => setBoards(data.boards)).catch(() => setBoards([]));
    void api.get<Capabilities>('/api/system/capabilities').then(setCapabilities).catch(() => setCapabilities(null));
  }, []);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setNewOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const stats = useMemo(() => {
    const list = projects ?? [];
    return {
      total: list.length,
      wired: list.reduce((sum, p) => sum + p.wireCount, 0),
      compiled: list.filter((p) => p.lastCompile?.status === 'success').length,
      boards: new Set(list.map((p) => p.boardId)).size,
    };
  }, [projects]);

  const exportProject = async (project: ProjectSummary) => {
    try {
      await downloadFile(`/api/projects/${project.id}/export`, `${project.name}.voltix`);
      toast.success('Projeto exportado.');
    } catch (error) {
      toast.error('Falha ao exportar', error instanceof Error ? error.message : undefined);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/api/projects/${deleteTarget.id}`);
      toast.success('Projeto excluído.');
      setDeleteTarget(null);
      await load();
    } catch (error) {
      toast.error('Falha ao excluir', error instanceof Error ? error.message : undefined);
    } finally {
      setDeleting(false);
    }
  };

  const importFile = async (file: File) => {
    setImporting(true);
    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error('O arquivo não é um JSON válido.');
      }
      const result = await api.post<{ project: { id: string }; warnings: string[] }>('/api/projects/import', parsed);
      toast.success('Projeto importado.', result.warnings[0]);
      navigate(`/lab/${result.project.id}`);
    } catch (error) {
      toast.error('Importação recusada', error instanceof Error ? error.message : undefined);
    } finally {
      setImporting(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const firstName = profile?.name.split(' ')[0] ?? 'engenheiro';

  return (
    <div className="page">
      {profile && !profile.onboardingDone ? (
        <div className="onboard-strip">
          <span className="step-num">1</span>
          <div>
            <strong style={{ fontSize: 13 }}>Primeira vez na bancada?</strong>
            <div className="small muted">Uma introdução de 1 minuto mostra o que é real, o que é catálogo e como compilar o primeiro sketch.</div>
          </div>
          <Link to="/onboarding" className="btn btn-sm">
            Começar <ArrowRight size={14} />
          </Link>
        </div>
      ) : null}

      <div className="dash-hero">
        <section className="hero-card">
          <div>
            <div className="eyebrow" style={{ marginBottom: 10 }}>
              BANCADA · {new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}
            </div>
            <h1>Olá, {firstName}. O que vamos energizar hoje?</h1>
            <p className="hero-sub">
              Monte na protoboard, escreva o firmware e execute no ATmega328P virtual. Cada tensão vem do solver; cada linha serial vem da UART.
            </p>
          </div>
          <div className="hero-cta">
            <button className="btn btn-primary" onClick={() => setNewOpen(true)}>
              <Plus /> Novo projeto
            </button>
            <button className="btn" onClick={() => fileInput.current?.click()} disabled={importing}>
              {importing ? <Spinner /> : <FileUp />} Importar .voltix
            </button>
            <Link className="btn btn-ghost" to="/catalog">
              Explorar catálogo <ArrowUpRight size={14} />
            </Link>
          </div>
          <svg className="hero-motif" viewBox="0 0 240 200" fill="none" aria-hidden="true">
            <g stroke="var(--accent)" strokeOpacity="0.28">
              <path d="M20 160h46l20-20h52l18 18h62" />
              <path d="M40 60h40l24 24h60l22-22h44" />
              <path d="M120 200v-38l18-18h82" />
            </g>
            <g fill="var(--accent)" fillOpacity="0.5">
              <circle cx="20" cy="160" r="3" />
              <circle cx="218" cy="158" r="3" />
              <circle cx="40" cy="60" r="3" />
              <circle cx="230" cy="62" r="3" />
            </g>
            <rect x="88" y="86" width="54" height="42" rx="5" fill="var(--surface)" stroke="var(--accent)" strokeOpacity="0.4" />
            <rect x="100" y="98" width="30" height="18" rx="2" fill="var(--ink)" fillOpacity="0.8" />
          </svg>
        </section>
        <div className="side-metrics">
          <div className="metric-card">
            <span className="metric-icon">
              <FolderOpen />
            </span>
            <div>
              <div className="metric-value">{projects === null ? '—' : stats.total}</div>
              <div className="metric-label">projetos na bancada</div>
            </div>
            <span className="badge" style={{ marginLeft: 'auto' }}>
              {filter === 'favorites' ? 'favoritos' : 'ativos'}
            </span>
          </div>
          <div className="metric-card">
            <span className="metric-icon">
              <Zap />
            </span>
            <div>
              <div className="metric-value">{stats.wired}</div>
              <div className="metric-label">conexões modeladas</div>
            </div>
          </div>
          <div className="metric-card">
            <span className="metric-icon">
              <Cpu />
            </span>
            <div>
              <div className="metric-value">{stats.compiled}</div>
              <div className="metric-label">HEX gerados com sucesso</div>
            </div>
            <span className={`badge ${capabilities?.toolchain.ready ? 'badge-success' : 'badge-warn'}`} style={{ marginLeft: 'auto' }}>
              <span className="dot" /> {capabilities?.toolchain.ready ? 'toolchain ok' : 'toolchain off'}
            </span>
          </div>
        </div>
      </div>

      {capabilities && !capabilities.toolchain.ready ? (
        <div className="notice warn" style={{ marginBottom: 18 }}>
          <Cpu size={15} />
          <div>
            <strong>Compilação indisponível neste ambiente.</strong> O arduino-cli ou o núcleo AVR não foi encontrado. Montagem, netlist, regras e
            salvamento continuam funcionando. Veja <code>docs/AMBIENTE.md</code> para instalar.
          </div>
        </div>
      ) : null}

      <div className="section-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <h2>Seus projetos</h2>
          <span className="badge">{projects?.length ?? 0}</span>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="input-group" style={{ width: 230 }}>
            <Search />
            <input className="input input-sm search-input" placeholder="Buscar projeto…" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar projetos" />
          </div>
          <div className="segmented" role="tablist" aria-label="Filtro de projetos">
            {FILTERS.map((item) => (
              <button key={item.id} role="tab" aria-selected={filter === item.id} className={filter === item.id ? 'active' : ''} onClick={() => setFilter(item.id)}>
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {projects === null ? (
        <div className="project-grid">
          {[0, 1, 2].map((i) => (
            <div className="project-card-skeleton" key={i} />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <CircuitBoardIcon />
          </div>
          <h3>Nenhum projeto {filter === 'favorites' ? 'favorito' : filter === 'archived' ? 'arquivado' : 'aqui'}</h3>
          <p className="small" style={{ maxWidth: 430, margin: '4px auto 16px' }}>
            {query
              ? 'Nada corresponde à busca. Tente outro termo ou limpe o filtro.'
              : 'Comece pelo LED externo com resistor. Em menos de um minuto você tem um circuito montado, compilado e executando.'}
          </p>
          <button className="btn btn-primary" onClick={() => setNewOpen(true)}>
            <Plus /> Criar primeiro projeto
          </button>
        </div>
      ) : (
        <div className="project-grid">
          {projects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              onChanged={() => void load()}
              onDelete={setDeleteTarget}
              onExport={(p) => void exportProject(p)}
            />
          ))}
          <button className="project-card new-project-card" onClick={() => setNewOpen(true)}>
            <span className="plus-circle">
              <Plus size={17} />
            </span>
            <strong style={{ color: 'var(--ink)', fontSize: 13 }}>Novo projeto</strong>
            <span className="small">Template ou bancada vazia</span>
          </button>
        </div>
      )}

      <div className="section-head">
        <h2>Como o VOLTIX funciona</h2>
        <Link to="/guides" className="small">
          Ver guias <ArrowUpRight size={13} />
        </Link>
      </div>
      <div className="project-grid">
        {[
          {
            icon: LayoutGrid,
            title: '1. Monte o circuito',
            text: 'Arraste peças, encaixe na protoboard e conecte pinos. A netlist é recalculada a cada fio, com curtos e polaridade apontados.',
          },
          {
            icon: Pencil,
            title: '2. Compile de verdade',
            text: 'O servidor grava o sketch em um diretório isolado e chama arduino-cli com avr-gcc. Só um HEX válido libera a execução.',
          },
          {
            icon: Loader2,
            title: '3. Execute e observe',
            text: 'avr8js roda o ATmega328P a 16 MHz. LEDs usam corrente do solver; UART, GPIOs, timers e ADC alimentam serial, osciloscópio e lógica.',
          },
        ].map((step) => (
          <div key={step.title} className="card card-pad">
            <span className="metric-icon" style={{ marginBottom: 12 }}>
              <step.icon size={16} />
            </span>
            <h3>{step.title}</h3>
            <p className="small muted" style={{ marginTop: 5, lineHeight: 1.55 }}>
              {step.text}
            </p>
          </div>
        ))}
      </div>

      <input
        ref={fileInput}
        type="file"
        accept=".voltix,application/json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void importFile(file);
        }}
      />

      <NewProjectModal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        boards={boards}
        capabilities={capabilities}
        onCreated={(id) => navigate(`/lab/${id}`)}
      />

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Excluir projeto?"
        description="O documento, o histórico de versões e as compilações serão removidos. Esta ação não pode ser desfeita."
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setDeleteTarget(null)}>
              Cancelar
            </button>
            <button className="btn btn-danger" onClick={() => void confirmDelete()} disabled={deleting}>
              {deleting ? <Spinner /> : <Trash2 />} Excluir definitivamente
            </button>
          </>
        }
      >
        <div className="notice warn">
          <Trash2 size={15} />
          <span>
            <strong>{deleteTarget?.name}</strong> será excluído. Se quiser guardar uma cópia, exporte o arquivo .voltix antes.
          </span>
        </div>
      </Modal>
    </div>
  );
}

function CircuitBoardIcon() {
  return <CircuitBoard size={22} />;
}

