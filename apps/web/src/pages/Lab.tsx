import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bluetooth,
  Box,
  CheckCircle2,
  ChevronDown,
  Copy,
  CircleAlert,
  Code2,
  Cpu,
  Download,
  FilePlus2,
  FileText,
  GitBranch,
  Info,
  Layers,
  ListTree,
  Loader2,
  Menu,
  Moon,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCw,
  Save,
  ShieldAlert,
  Share2,
  Square,
  Sun,
  TerminalSquare,
  Trash2,
  Undo2,
  Waves,
  Wrench,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  canConnect,
  getBoard,
  getPart,
  validateCircuit,
  type PinRef,
  type Project,
  type RuleIssue,
} from '@voltix/core';
import { api, ApiError, downloadFile } from '../lib/api';
import type { Capabilities, CompileResult, SimState } from '../lib/types';
import { safeFilename, relativeTime } from '../lib/format';
import { useTheme } from '../state/theme';
import { useToast } from '../state/toast';
import { Logo } from '../components/Logo';
import { Modal, Spinner, StatusDot, SupportBadge } from '../components/ui';
import { useDocumentTitle } from '../lib/hooks';
import { useLab, type LabSelection } from '../lab/useLab';
import { useSimulation } from '../lab/useSimulation';
import { useBuzzerAudio } from '../lab/useBuzzerAudio';
import { LabScene } from '../lab/scene/LabScene';
import { CodeEditor } from '../lab/CodeEditor';
import { ComponentsPalette, Inspector } from '../lab/ComponentsPalette';
import { BluetoothPanel, ConsolePanel, LogicPanel, NetlistPanel, ProblemsPanel, ScopePanel, SerialPanel } from '../lab/Panels';

interface AccessInfo {
  owner: boolean;
  collaborator: boolean;
  readOnly: boolean;
}

type BottomTab = 'console' | 'serial' | 'bluetooth' | 'scope' | 'logic' | 'problems';

function contentSignature(project: Project): string {
  return JSON.stringify({ circuit: project.circuit, firmware: project.firmware });
}

const BOTTOM_TABS: Array<{ id: BottomTab; label: string; icon: typeof TerminalSquare }> = [
  { id: 'console', label: 'Console', icon: TerminalSquare },
  { id: 'serial', label: 'Serial', icon: Waves },
  { id: 'bluetooth', label: 'Bluetooth', icon: Bluetooth },
  { id: 'scope', label: 'Osciloscópio', icon: Zap },
  { id: 'logic', label: 'Lógica', icon: GitBranch },
  { id: 'problems', label: 'Problemas', icon: ShieldAlert },
];

function simStatusLabel(status: SimState | 'idle' | 'connecting'): string {
  switch (status) {
    case 'initializing':
    case 'preparing':
      return 'preparando';
    case 'compiling':
      return 'compilando';
    case 'compiled':
      return 'firmware carregado';
    case 'compile-failed':
      return 'falha de compilação';
    case 'running':
      return 'executando';
    case 'paused':
      return 'pausado';
    case 'failed':
      return 'erro';
    case 'stopped':
      return 'parado';
    case 'connecting':
      return 'conectando';
    default:
      return 'aguardando';
  }
}

export function LabPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const theme = useTheme();
  const toast = useToast();
  const projectId = id ?? null;
  const publicView = location.pathname.startsWith('/p/');

  const project = useLab((state) => state.project);
  const selection = useLab((state) => state.selection);
  const tool = useLab((state) => state.tool);
  const pendingPin = useLab((state) => state.pendingPin);
  const dirty = useLab((state) => state.dirty);
  const readOnlyFlag = useLab((state) => state.readOnly);
  const undoDepth = useLab((state) => state.undoStack.length);
  const redoDepth = useLab((state) => state.redoStack.length);

  const [access, setAccess] = useState<AccessInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [compiling, setCompiling] = useState(false);
  const [compileResult, setCompileResult] = useState<CompileResult | null>(null);
  const [compiledSignature, setCompiledSignature] = useState<string | null>(null);
  const [conflict, setConflict] = useState<Project | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [leftOpen, setLeftOpen] = useState(() => (typeof window === 'undefined' ? true : window.innerWidth > 1180));
  const [rightOpen, setRightOpen] = useState(() => (typeof window === 'undefined' ? true : window.innerWidth > 1040));
  const [newFileOpen, setNewFileOpen] = useState(false);
  const [newFileName, setNewFileName] = useState('extra.h');
  const [newFileError, setNewFileError] = useState<string | null>(null);
  const [currentFile, setCurrentFile] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [capsOpen, setCapsOpen] = useState(false);

  const saveChain = useRef<Promise<Project | null>>(Promise.resolve(null));
  const codeTimer = useRef<number | null>(null);
  const pendingCode = useRef<{ path: string; text: string } | null>(null);
  const loadedId = useRef<string | null>(null);

  const sim = useSimulation(projectId);
  useBuzzerAudio(sim.components);
  const readOnly = readOnlyFlag || publicView;
  const owner = Boolean(access?.owner) && !publicView;
  const board = project ? getBoard(project.boardId) : undefined;
  const canCompile = Boolean(owner && board?.support.compile && board.supportTier === 'integrated');
  const running = sim.status === 'running';
  const simActive = sim.status === 'running' || sim.status === 'paused';
  const simBusy = sim.status === 'connecting' || sim.status === 'preparing' || sim.status === 'initializing' || sim.status === 'compiling';
  const currentSignature = project ? contentSignature(project) : null;
  const stale = compileResult?.status === 'success' && compiledSignature !== null && currentSignature !== compiledSignature;

  useDocumentTitle(project ? `${project.name} — Laboratório` : 'Laboratório');

  /* ---------------------------------------------------------------- */
  /* Carga do documento                                               */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    useLab.getState().reset();
    setLoading(true);
    setLoadError(null);
    setCompileResult(null);
    setCompiledSignature(null);
    setLastSaved(null);
    setCurrentFile(null);
    api
      .get<{ project: Project; access: AccessInfo }>(`/api/projects/${projectId}`)
      .then(({ project: loaded, access: loadedAccess }) => {
        if (cancelled) return;
        loadedId.current = loaded.id;
        useLab.getState().init(loaded, loadedAccess.readOnly || publicView);
        setAccess(loadedAccess);
        setCurrentFile(loaded.firmware.entryFile);
        setNameDraft(loaded.name);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setLoadError(error instanceof ApiError ? error.message : 'Não foi possível abrir o projeto.');
        setLoading(false);
      });
    void api.get<Capabilities>('/api/system/capabilities').then(setCapabilities).catch(() => setCapabilities(null));
    return () => {
      cancelled = true;
    };
  }, [projectId, publicView]);

  useEffect(() => {
    if (!project) return;
    setNameDraft(project.name);
  }, [project?.name, project]);

  useEffect(() => {
    if (!project) return;
    const files = project.firmware.files;
    if (!currentFile || !files.some((file) => file.path === currentFile)) {
      setCurrentFile(project.firmware.entryFile);
    }
  }, [project, currentFile]);

  /* ---------------------------------------------------------------- */
  /* Salvamento com fila e resolução de conflito                      */
  /* ---------------------------------------------------------------- */

  const saveNow = useCallback(
    async (options: { force?: boolean } = {}): Promise<Project | null> => {
      if (!projectId || readOnly) return useLab.getState().project;
      const task = async (): Promise<Project | null> => {
        const state = useLab.getState();
        const snapshot = state.project;
        if (!snapshot) return null;
        if (!options.force && state.dirty === 0) return snapshot;
        const dirtyAt = state.dirty;
        setSaving(true);
        try {
          const result = await api.put<{ project: Project }>(`/api/projects/${projectId}/document`, {
            project: snapshot,
            baseVersion: snapshot.version,
          });
          const latest = useLab.getState();
          latest.markSaved(result.project, { preserveLocal: latest.dirty !== dirtyAt });
          setLastSaved(new Date().toISOString());
          return useLab.getState().project;
        } catch (error) {
          if (error instanceof ApiError && error.status === 409) {
            const details = error.details as { project?: Project } | undefined;
            if (details?.project) {
              setConflict(details.project);
              useLab.getState().setConflict(details.project);
            }
          }
          throw error;
        } finally {
          setSaving(false);
        }
      };
      const next = saveChain.current.catch(() => null).then(task);
      saveChain.current = next;
      return next;
    },
    [projectId, readOnly],
  );

  useEffect(() => {
    if (readOnly || dirty === 0) return;
    const timer = window.setTimeout(() => {
      void saveNow().catch(() => {
        /* conflito abre o diálogo; falhas de rede viram toast no handler manual */
      });
    }, 1300);
    return () => window.clearTimeout(timer);
  }, [dirty, readOnly, saveNow]);

  const flushCode = useCallback(() => {
    if (codeTimer.current) {
      window.clearTimeout(codeTimer.current);
      codeTimer.current = null;
    }
    const pending = pendingCode.current;
    pendingCode.current = null;
    if (!pending) return;
    const state = useLab.getState();
    const file = state.project?.firmware.files.find((item) => item.path === pending.path);
    if (file && file.content !== pending.text) state.updateFirmwareFile(pending.path, pending.text);
  }, []);

  const scheduleCode = useCallback(
    (path: string, text: string) => {
      pendingCode.current = { path, text };
      if (codeTimer.current) window.clearTimeout(codeTimer.current);
      codeTimer.current = window.setTimeout(() => {
        codeTimer.current = null;
        flushCode();
      }, 380);
    },
    [flushCode],
  );

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      flushCode();
      if (useLab.getState().dirty > 0) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      flushCode();
    };
  }, [flushCode]);

  const manualSave = async () => {
    flushCode();
    try {
      const saved = await saveNow({ force: true });
      if (saved) toast.success('Projeto salvo.', `Versão ${saved.version}.`);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 409)) {
        toast.error('Falha ao salvar', error instanceof Error ? error.message : undefined);
      }
    }
  };

  const resolveConflict = (mode: 'server' | 'mine') => {
    if (!conflict) return;
    if (mode === 'server') {
      useLab.getState().replaceFromServer(conflict);
      setCurrentFile(conflict.firmware.entryFile);
      setConflict(null);
      toast.info('Versão do servidor carregada.');
    } else {
      useLab.getState().rebase(conflict.version);
      setConflict(null);
      flushCode();
      window.setTimeout(() => {
        void saveNow({ force: true })
          .then(() => toast.success('Sua versão foi salva por cima da revisão do servidor.'))
          .catch(() => toast.error('Ainda há conflito', 'Recarregue a versão do servidor.'));
      }, 30);
    }
  };

  /* ---------------------------------------------------------------- */
  /* Compilação e execução                                            */
  /* ---------------------------------------------------------------- */

  const compile = useCallback(async () => {
    if (!projectId || !project || !owner) return;
    if (!board?.support.compile || board.supportTier !== 'integrated') {
      toast.info('Compilação indisponível para esta placa', 'Uno R3 e Nano têm toolchain integrado; as demais são catálogo.');
      return;
    }
    flushCode();
    setCompiling(true);
    if (simActive) sim.stop();
    try {
      const saved = await saveNow();
      if (!saved) return;
      const result = await api.post<CompileResult>(`/api/projects/${projectId}/compile`, { expectedVersion: saved.version });
      setCompileResult(result);
      setCompiledSignature(contentSignature(saved));
      if (result.status === 'success') {
        toast.success('HEX gerado', `${result.stats.programBytes ?? '?'} bytes · ${(result.durationMs / 1000).toFixed(2)} s · ${result.isolation}`);
        sim.start(result.runId, sim.speed);
        useLab.getState().updateLayoutLocal({ bottomTab: 'serial', bottomCollapsed: false });
      } else {
        toast.error('Compilação falhou', result.message);
        useLab.getState().updateLayoutLocal({ bottomTab: 'problems', bottomCollapsed: false });
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        toast.error('Salve antes de compilar', error.message);
      } else {
        toast.error('Não foi possível compilar', error instanceof Error ? error.message : undefined);
      }
    } finally {
      setCompiling(false);
    }
  }, [board, flushCode, owner, project, projectId, saveNow, sim, simActive, toast]);

  const run = () => {
    if (!compileResult || compileResult.status !== 'success') {
      toast.info('Compile primeiro', 'A execução usa o HEX gerado pelo arduino-cli.');
      return;
    }
    if (stale) {
      toast.info('Firmware desatualizado', 'O circuito ou o código mudou desde a compilação. Compile novamente.');
      return;
    }
    sim.start(compileResult.runId, sim.speed);
    useLab.getState().updateLayoutLocal({ bottomTab: 'serial', bottomCollapsed: false });
  };

  const setBottomTab = (tab: BottomTab) => {
    if (useLab.getState().project?.layout.bottomTab !== tab) useLab.getState().updateLayoutLocal({ bottomTab: tab });
  };

  const setView = (view: '3d' | 'code' | 'netlist') => {
    if (useLab.getState().project?.layout.view !== view) useLab.getState().updateLayoutLocal({ view });
  };

  /* ---------------------------------------------------------------- */
  /* Interações da bancada                                            */
  /* ---------------------------------------------------------------- */

  const handlePinClick = useCallback(
    (ref: PinRef) => {
      const state = useLab.getState();
      if (!state.project) return;
      if (readOnly) {
        state.selectInstance(ref.instanceId);
        return;
      }
      if (state.tool !== 'wire') {
        state.setSelection({ kind: 'pin', instanceId: ref.instanceId, pinId: ref.pinId });
        state.setTool('wire');
        state.setPendingPin(ref);
        toast.info('Ponto de partida definido', 'Clique no pino de destino. Esc cancela.');
        return;
      }
      const pending = state.pendingPin;
      if (!pending) {
        state.setPendingPin(ref);
        return;
      }
      if (pending.instanceId === ref.instanceId && pending.pinId === ref.pinId) {
        state.setPendingPin(null);
        return;
      }
      const check = canConnect(state.project.circuit, pending, ref);
      if (!check.ok) {
        toast.error('Conexão recusada', check.reason);
        return;
      }
      const ok = state.addWire(pending, ref);
      if (ok) {
        toast.success('Fio conectado.', 'Netlist recalculada.');
      } else {
        toast.error('Não foi possível conectar', 'Verifique os pinos e o modo de fio.');
      }
    },
    [readOnly, toast],
  );

  const onMoveInstance = useCallback((instanceId: string, position: { x: number; y: number; z: number }) => {
    useLab.getState().moveInstance(instanceId, position);
  }, []);

  const onButton = useCallback(
    (instanceId: string, pressed: boolean) => {
      if (simActive) sim.pressButton(instanceId, pressed);
    },
    [sim, simActive],
  );

  const onBackground = useCallback(() => {
    useLab.getState().setSelection(null);
  }, []);

  const removeSelection = useCallback(() => {
    const current = useLab.getState().selection;
    if (!current) return;
    if (current.kind === 'instance' && current.id === useLab.getState().project?.circuit.boardInstanceId) {
      toast.info('A placa principal não pode ser removida.');
      return;
    }
    useLab.getState().removeSelection();
    toast.info('Item removido.', 'Ctrl+Z desfaz.');
  }, [toast]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isField = Boolean(target?.closest('input, textarea, select, [contenteditable="true"], .monaco-editor'));
      if (isField) return;
      const meta = event.ctrlKey || event.metaKey;
      if (meta && event.key.toLowerCase() === 'z' && !event.shiftKey) {
        event.preventDefault();
        useLab.getState().undo();
      } else if (meta && (event.key.toLowerCase() === 'y' || (event.key.toLowerCase() === 'z' && event.shiftKey))) {
        event.preventDefault();
        useLab.getState().redo();
      } else if (meta && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void manualSave();
      } else if (event.key === 'Escape') {
        useLab.getState().setPendingPin(null);
        useLab.getState().setSelection(null);
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        removeSelection();
      } else if (!meta && event.key.toLowerCase() === 'w') {
        useLab.getState().setTool('wire');
      } else if (!meta && event.key.toLowerCase() === 'v') {
        useLab.getState().setTool('select');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [removeSelection]);

  /* ---------------------------------------------------------------- */
  /* Firmware                                                         */
  /* ---------------------------------------------------------------- */

  const firmwareFile = project?.firmware.files.find((file) => file.path === currentFile) ?? project?.firmware.files[0];

  const addFile = () => {
    if (!project) return;
    const path = newFileName.trim();
    if (!/^[A-Za-z0-9_-][A-Za-z0-9_./-]*\.(ino|h|hpp|cpp|c)$/.test(path) || path.includes('..')) {
      setNewFileError('Use um nome como helper.h ou sensor.cpp (sem caminhos com ..).');
      return;
    }
    if (project.firmware.files.some((file) => file.path === path)) {
      setNewFileError('Já existe um arquivo com esse nome.');
      return;
    }
    useLab.getState().addFirmwareFile(path);
    setCurrentFile(path);
    setNewFileOpen(false);
    setNewFileError(null);
  };

  const removeFile = (path: string) => {
    if (!project) return;
    if (path === project.firmware.entryFile) {
      toast.info('O arquivo de entrada não pode ser excluído.');
      return;
    }
    flushCode();
    useLab.getState().removeFirmwareFile(path);
    if (currentFile === path) setCurrentFile(project.firmware.entryFile);
  };

  /* ---------------------------------------------------------------- */
  /* Derivados                                                        */
  /* ---------------------------------------------------------------- */

  const rules = useMemo(() => (project ? validateCircuit(project.circuit) : null), [project?.circuit]);
  const issues: RuleIssue[] = rules?.issues ?? [];
  const counts = rules?.counts ?? { error: 0, warning: 0, suspect: 0, info: 0 };
  const runtimeMap = useMemo(() => new Map(sim.components.map((state) => [state.instanceId, state])), [sim.components]);
  const bluetoothModules = useMemo(() => {
    if (!project) return [];
    return project.circuit.instances.flatMap((instance) => {
      const part = getPart(instance.componentId);
      if (part?.simulationModel !== 'bluetooth-classic' && part?.simulationModel !== 'bluetooth-ble') return [];
      const state = sim.components.find(
        (item): item is Extract<typeof item, { type: 'bluetooth' }> => item.type === 'bluetooth' && item.instanceId === instance.id,
      );
      return [{ instanceId: instance.id, reference: instance.reference, name: part.name, model: part.model, state }];
    });
  }, [project, sim.components]);
  const selectedId = selection?.kind === 'instance' ? selection.id : null;
  const selectedRuntime = selection?.kind === 'instance' ? runtimeMap.get(selection.id) : undefined;
  const currentLayout = project?.layout;
  const bottomTab = (currentLayout?.bottomTab ?? 'console') as BottomTab;

  const toggleVisibility = async () => {
    if (!project || !owner) return;
    const next = project.visibility === 'public' ? 'private' : 'public';
    try {
      const result = await api.patch<{ project: Project }>(`/api/projects/${project.id}`, { visibility: next });
      useLab.getState().patchLocalMeta({ visibility: result.project.visibility });
      if (next === 'public') {
        const url = `${window.location.origin}/p/${project.id}`;
        await navigator.clipboard?.writeText(url).catch(() => undefined);
        toast.success('Projeto publicado para leitura.', `Link copiado: ${url}`);
      } else {
        toast.info('Projeto voltou a ser privado.');
      }
    } catch (error) {
      toast.error('Não foi possível alterar a visibilidade', error instanceof Error ? error.message : undefined);
    }
  };

  const duplicateProject = async () => {
    if (!project) return;
    try {
      const result = await api.post<{ project: { id: string } }>(`/api/projects/${project.id}/duplicate`, {
        name: `${project.name} (cópia)`,
      });
      toast.success('Projeto duplicado.', 'A cópia abre pronta para editar e compilar.');
      navigate(`/lab/${result.project.id}`);
    } catch (error) {
      toast.error('Não foi possível duplicar', error instanceof Error ? error.message : undefined);
    }
  };

  const copyPublicLink = async () => {
    if (!project) return;
    const url = `${window.location.origin}/p/${project.id}`;
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    toast.success('Link público copiado.', url);
  };

  const exportProject = async () => {
    if (!project) return;
    try {
      await downloadFile(`/api/projects/${project.id}/export`, safeFilename(project.name, 'voltix'));
      toast.success('Arquivo .voltix exportado.');
    } catch (error) {
      toast.error('Falha ao exportar', error instanceof Error ? error.message : undefined);
    }
  };

  const downloadHex = async () => {
    if (!compileResult?.artifact.url) return;
    try {
      await downloadFile(compileResult.artifact.url, 'firmware.hex');
    } catch (error) {
      toast.error('Falha ao baixar o HEX', error instanceof Error ? error.message : undefined);
    }
  };

  /* ---------------------------------------------------------------- */
  /* Render                                                           */
  /* ---------------------------------------------------------------- */

  if (loading) {
    return (
      <div className="lab-loading">
        <Logo />
        <Spinner label="Abrindo o laboratório 3D…" />
      </div>
    );
  }

  if (loadError || !project) {
    return (
      <div className="lab-loading">
        <Logo />
        <div className="empty-state" style={{ boxShadow: 'none', border: 0, background: 'transparent' }}>
          <div className="empty-icon">
            <ShieldAlert size={20} />
          </div>
          <h3>{loadError ?? 'Projeto não encontrado'}</h3>
          <p className="small">Confira o endereço ou volte para a lista de projetos.</p>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button className="btn btn-primary" onClick={() => navigate('/')}>
              Voltar para os projetos
            </button>
          </div>
        </div>
      </div>
    );
  }

  const saveLabel = saving ? 'Salvando…' : dirty > 0 ? 'Alterações locais' : lastSaved ? `Salvo ${relativeTime(lastSaved)}` : 'Sincronizado';
  const supportLabel = board?.supportTier ?? 'cataloged';

  return (
    <div className="lab-shell">
      <header className="lab-topbar">
        <div className="lab-topbar-left">
          <Link to="/" className="icon-btn" aria-label="Voltar aos projetos" title="Projetos">
            <ArrowLeft size={16} />
          </Link>
          <Logo compact />
          <div className="lab-project-title">
            <input
              className="lab-title-input"
              value={nameDraft}
              disabled={readOnly}
              onChange={(event) => setNameDraft(event.target.value)}
              onBlur={() => {
                const next = nameDraft.trim();
                if (!next) {
                  setNameDraft(project.name);
                  return;
                }
                if (next !== project.name) useLab.getState().renameProject(next);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
              }}
              aria-label="Nome do projeto"
            />
            <div className="lab-project-sub">
              <span className={`badge ${supportLabel === 'integrated' ? 'badge-success' : ''}`}>{board?.name ?? project.boardId}</span>
              <SupportBadge tier={supportLabel as 'integrated' | 'compilable' | 'cataloged'} />
              <span className="faint mono">v{project.version}</span>
              {publicView ? (
                <span className="badge">
                  <CircleAlert size={10} /> leitura pública
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="lab-topbar-status">
          <button className="save-chip" onClick={() => void manualSave()} disabled={readOnly || saving || dirty === 0} title="Salvar agora (Ctrl+S)">
            {saving ? <Loader2 className="spin" size={12} /> : dirty > 0 ? <CircleAlert size={12} /> : <CheckCircle2 size={12} />}
            <span>{saveLabel}</span>
          </button>
          <span className={`sim-chip ${sim.status}`}>
            <StatusDot kind={running ? 'ok' : sim.status === 'paused' ? 'warn' : sim.status === 'failed' ? 'err' : 'idle'} />
            {simStatusLabel(sim.status)}
            {running && sim.metrics ? <span className="mono">{sim.metrics.realtimeRatio.toFixed(1)}×</span> : null}
          </span>
        </div>

        <div className="lab-topbar-actions">
          <button className="icon-btn" onClick={() => setLeftOpen((v) => !v)} aria-label="Alternar componentes" title="Componentes" aria-pressed={leftOpen}>
            <Layers size={15} />
          </button>
          <button className="icon-btn" onClick={() => setRightOpen((v) => !v)} aria-label="Alternar inspetor" title="Inspetor" aria-pressed={rightOpen}>
            <Wrench size={15} />
          </button>
          <div className="lab-action-group">
            <button className="icon-btn" onClick={() => useLab.getState().undo()} disabled={readOnly || undoDepth === 0} aria-label="Desfazer" title="Desfazer (Ctrl+Z)">
              <Undo2 size={15} />
            </button>
            <button className="icon-btn" onClick={() => useLab.getState().redo()} disabled={readOnly || redoDepth === 0} aria-label="Refazer" title="Refazer (Ctrl+Y)">
              <Redo2 size={15} />
            </button>
          </div>
          <div className="lab-action-group">
            <button className="btn btn-sm" onClick={() => useLab.getState().setTool('select')} aria-pressed={tool === 'select'} title="Selecionar e mover (V)">
              <Box size={13} /> <span className="lab-hide-sm">Selecionar</span>
            </button>
            <button className={`btn btn-sm ${tool === 'wire' ? 'btn-primary' : ''}`} onClick={() => useLab.getState().setTool('wire')} aria-pressed={tool === 'wire'} title="Conectar fios (W)">
              <Zap size={13} /> <span className="lab-hide-sm">Fio</span>
            </button>
          </div>
          <button className="btn btn-primary lab-compile-btn" onClick={() => void compile()} disabled={!canCompile || compiling} title={canCompile ? 'Compilar com arduino-cli' : 'Somente Uno R3/Nano integradas e o dono do projeto podem compilar'}>
            {compiling ? <Spinner /> : <Cpu size={14} />}
            <span>{compiling ? 'Compilando…' : 'Compilar'}</span>
          </button>
          {running ? (
            <button className="icon-btn" onClick={sim.pause} aria-label="Pausar simulação" title="Pausar">
              <Pause size={15} />
            </button>
          ) : sim.status === 'paused' ? (
            <button className="icon-btn" onClick={sim.resume} aria-label="Continuar simulação" title="Continuar">
              <Play size={15} />
            </button>
          ) : (
            <button className="icon-btn" onClick={run} disabled={!compileResult || compileResult.status !== 'success' || stale || readOnly} aria-label="Executar firmware compilado" title="Executar firmware compilado (compile antes)">
              <Play size={15} />
            </button>
          )}
          <button className="icon-btn" onClick={sim.stop} disabled={!simActive && sim.status !== 'connecting'} aria-label="Parar simulação" title="Parar">
            <Square size={14} />
          </button>
          <select
            className="select input-sm speed-select"
            value={sim.speed}
            onChange={(event) => {
              const value = Number(event.target.value);
              sim.setSpeed(value);
              if (owner && project.simulation.speed !== value) useLab.getState().updateSimulationLocal({ speed: value });
            }}
            aria-label="Velocidade da simulação"
            disabled={readOnly}
          >
            {[0.25, 0.5, 1, 2, 4, 8].map((value) => (
              <option key={value} value={value}>
                {value}×
              </option>
            ))}
          </select>
          <button className="icon-btn" onClick={() => theme.setChoice(theme.resolved === 'dark' ? 'light' : 'dark')} aria-label="Alternar tema">
            {theme.resolved === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <details className="lab-overflow">
            <summary className="icon-btn" aria-label="Mais ações">
              <MoreHorizontal size={16} />
            </summary>
            <div className="menu">
              <button onClick={() => void manualSave()} disabled={readOnly}>
                <Save /> Salvar agora
              </button>
              <button onClick={() => void exportProject()}>
                <Download /> Exportar .voltix
              </button>
              <button onClick={() => void toggleVisibility()} disabled={!owner}>
                <Share2 /> {project.visibility === 'public' ? 'Tornar privado' : 'Publicar link de leitura'}
              </button>
              {project.visibility === 'public' ? (
                <button onClick={() => void copyPublicLink()}>
                  <Copy /> Copiar link de leitura
                </button>
              ) : null}
              {compileResult?.status === 'success' ? (
                <button onClick={() => void downloadHex()}>
                  <FileText /> Baixar Intel HEX
                </button>
              ) : null}
              <div className="menu-sep" />
              <button onClick={() => navigate('/catalog?tab=components')}>
                <Layers /> Catálogo de peças
              </button>
              <button onClick={() => setCapsOpen(true)}>
                <Info /> Capacidades do servidor
              </button>
            </div>
          </details>
        </div>
      </header>

      {readOnly ? (
        <div className="lab-readonly">
          <ShieldAlert size={13} />
          <span>
            {publicView
              ? 'Link de leitura: a montagem e o firmware estão visíveis, mas não são editáveis.'
              : 'Este projeto está em modo somente leitura.'}
          </span>
          {publicView ? (
            <>
              <button className="btn btn-sm" onClick={() => navigate(`/lab/${project.id}`)}>
                <Wrench size={12} /> Editar nesta bancada
              </button>
              <button className="btn btn-sm btn-primary" onClick={() => void duplicateProject()}>
                <Copy size={12} /> Duplicar e editar
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      <div className="lab-body">
        <aside className={`lab-left ${leftOpen ? 'is-open' : 'is-closed'}`} aria-label="Componentes e bancada">
          <ComponentsPalette
            project={project}
            selectedId={selectedId}
            readOnly={readOnly}
            onAdd={(componentId) => {
              useLab.getState().addPart(componentId);
            }}
            onSelect={(instanceId) => useLab.getState().selectInstance(instanceId)}
            onStartWire={() => useLab.getState().setTool('wire')}
            onOpenCatalog={() => navigate('/catalog?tab=components')}
          />
        </aside>

        <section className="lab-main">
          <div className="lab-viewbar">
            <div className="segmented">
              <button className={currentLayout?.view === '3d' || !currentLayout ? 'active' : ''} onClick={() => setView('3d')} aria-pressed={currentLayout?.view === '3d'}>
                <Box size={13} /> Bancada 3D
              </button>
              <button className={currentLayout?.view === 'code' ? 'active' : ''} onClick={() => setView('code')} aria-pressed={currentLayout?.view === 'code'}>
                <Code2 size={13} /> Código
              </button>
              <button className={currentLayout?.view === 'netlist' ? 'active' : ''} onClick={() => setView('netlist')} aria-pressed={currentLayout?.view === 'netlist'}>
                <ListTree size={13} /> Netlist
              </button>
            </div>
            <div className="lab-viewbar-meta">
              <span className="small faint mono">
                {project.circuit.instances.length} peças · {project.circuit.wires.length} fios · {project.firmware.files.length} arquivos
              </span>
              {tool === 'wire' ? (
                <span className="badge badge-accent">
                  <Zap size={10} /> modo fio {pendingPin ? '· escolha o destino' : '· escolha a origem'}
                </span>
              ) : null}
              <button className="icon-btn" onClick={() => setLeftOpen((v) => !v)} aria-label="Componentes" title="Componentes">
                <Layers size={14} />
              </button>
              <button className="icon-btn" onClick={() => setRightOpen((v) => !v)} aria-label="Inspetor" title="Inspetor">
                <Wrench size={14} />
              </button>
            </div>
          </div>

          {compileResult ? (
            <div className={`compile-strip ${compileResult.status}`}>
              {compileResult.status === 'success' ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
              <div className="compile-strip-main">
                <strong>
                  {compileResult.status === 'success' ? 'Compilação real concluída' : compileResult.status === 'unavailable' ? 'Toolchain indisponível' : 'Compilação falhou'}
                </strong>
                <span className="small">
                  {compileResult.message} · {(compileResult.durationMs / 1000).toFixed(2)} s · {compileResult.isolation}
                  {compileResult.stats.programBytes !== null ? ` · flash ${compileResult.stats.programBytes}/${compileResult.stats.programMax} B` : ''}
                  {compileResult.artifact.sha256 ? ` · sha256 ${compileResult.artifact.sha256.slice(0, 12)}…` : ''}
                </span>
              </div>
              {stale ? <span className="badge badge-warn">desatualizado</span> : null}
              <div className="compile-strip-actions">
                {compileResult.status === 'success' ? (
                  <>
                    <button className="btn btn-sm btn-primary" onClick={run} disabled={stale || readOnly}>
                      <Play size={12} /> Executar
                    </button>
                    <button className="btn btn-sm" onClick={() => void downloadHex()} disabled={!compileResult.artifact.available}>
                      <Download size={12} /> HEX
                    </button>
                  </>
                ) : (
                  <button className="btn btn-sm" onClick={() => setBottomTab('problems')}>
                    Ver problemas
                  </button>
                )}
                <button className="icon-btn" onClick={() => setCompileResult(null)} aria-label="Fechar resultado">
                  <X size={13} />
                </button>
              </div>
            </div>
          ) : null}

          {board && board.supportTier !== 'integrated' ? (
            <div className="lab-board-warning">
              <Info size={14} />
              <span>
                <strong>{board.name}</strong> é uma placa de catálogo. O VOLTIX permite montar e documentar, mas não afirma compilação nem
                execução para este hardware.
              </span>
            </div>
          ) : null}

          <div className="lab-viewport">
            <div className="lab-view-pane" style={{ display: currentLayout?.view === 'code' ? 'none' : undefined }}>
              {currentLayout?.view === 'code' ? null : currentLayout?.view === 'netlist' ? (
                <NetlistPanel circuit={project.circuit} voltages={sim.voltages} onSelectPin={(ref) => useLab.getState().selectInstance(ref.instanceId)} />
              ) : (
                <LabScene
                  project={project}
                  dark={theme.resolved === 'dark'}
                  selectedId={selectedId}
                  selectedKind={selection?.kind === 'instance' || selection?.kind === 'wire' ? selection.kind : null}
                  pendingPin={pendingPin}
                  tool={tool}
                  readOnly={readOnly}
                  runtime={runtimeMap}
                  simActive={simActive}
                  running={running}
                  serialActive={running && sim.serial.length > 0}
                  onSelectInstance={(instanceId) => useLab.getState().selectInstance(instanceId)}
                  onSelectWire={(wireId) => useLab.getState().setSelection({ kind: 'wire', id: wireId })}
                  onPinClick={handlePinClick}
                  onButton={onButton}
                  onInput={(instanceId, key, value) => sim.setComponentInput(instanceId, key, value)}
                  onMoveInstance={onMoveInstance}
                  onRotateInstance={(id) => useLab.getState().rotateInstance(id)}
                  onBackground={onBackground}
                />
              )}
              {tool === 'wire' && currentLayout?.view !== 'netlist' ? (
                <div className="scene-hint">
                  <Zap size={12} /> {pendingPin ? 'Clique no pino de destino · Esc cancela' : 'Clique em um pino ou furo para começar o fio'}
                </div>
              ) : currentLayout?.view !== 'code' ? (
                <div className="scene-hint">
                  <Box size={12} /> Arraste peças e a placa para mover · arraste o fundo para orbitar · scroll para zoom
                </div>
              ) : null}
            </div>
            {currentLayout?.view === 'code' ? (
              <div className="lab-view-pane code-view">
                <div className="file-tabs">
                  <div className="file-tab-list">
                    {project.firmware.files.map((file) => (
                      <button
                        key={file.path}
                        className={`file-tab ${currentFile === file.path ? 'active' : ''}`}
                        onClick={() => {
                          flushCode();
                          setCurrentFile(file.path);
                          if (file.path.endsWith('.ino')) useLab.getState().setEntryFile(file.path);
                        }}
                      >
                        <FileText size={12} /> {file.path}
                        {file.path === project.firmware.entryFile ? <span className="badge">entrada</span> : null}
                        {file.path !== project.firmware.entryFile && project.firmware.files.length > 1 ? (
                          <span
                            role="button"
                            tabIndex={0}
                            className="file-remove"
                            aria-label={`Excluir ${file.path}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              removeFile(file.path);
                            }}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.stopPropagation();
                                removeFile(file.path);
                              }
                            }}
                          >
                            <X size={11} />
                          </span>
                        ) : null}
                      </button>
                    ))}
                  </div>
                  <button className="btn btn-ghost btn-sm" onClick={() => setNewFileOpen(true)} disabled={readOnly}>
                    <FilePlus2 size={13} /> Novo arquivo
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => void manualSave()} disabled={readOnly} title="Salvar (Ctrl+S)">
                    <Save size={13} /> Salvar
                  </button>
                </div>
                {firmwareFile ? (
                  <CodeEditor
                    path={firmwareFile.path}
                    value={firmwareFile.content}
                    dark={theme.resolved === 'dark'}
                    readOnly={readOnly}
                    visible={currentLayout?.view === 'code'}
                    onChange={(text) => scheduleCode(firmwareFile.path, text)}
                    onSave={() => void manualSave()}
                    onCompile={() => void compile()}
                  />
                ) : (
                  <div className="panel-empty">Nenhum arquivo de firmware neste projeto.</div>
                )}
                <div className="code-statusbar">
                  <span className="mono">{project.firmware.entryFile} é o esboço principal; .h/.cpp são enviados ao arduino-cli.</span>
                  <span className="mono">{firmwareFile?.content.split('\n').length ?? 0} linhas · UTF-8 · LF</span>
                </div>
              </div>
            ) : null}
          </div>

          <div className={`lab-bottom ${currentLayout?.bottomCollapsed ? 'collapsed' : ''} ${bottomTab === 'bluetooth' ? 'tall' : ''}`}>
            <div className="lab-bottom-head">
              <div className="tabs">
                {BOTTOM_TABS.map((tab) => (
                  <button key={tab.id} aria-selected={bottomTab === tab.id} onClick={() => { setBottomTab(tab.id); if (currentLayout?.bottomCollapsed) useLab.getState().updateLayoutLocal({ bottomCollapsed: false }); }}>
                    <tab.icon size={12} /> {tab.label}
                    {tab.id === 'problems' && counts.error + counts.warning > 0 ? <span className="badge badge-warn">{counts.error + counts.warning}</span> : null}
                    {tab.id === 'serial' && running ? <span className="live-dot" /> : null}
                  </button>
                ))}
              </div>
              <div className="lab-bottom-actions">
                <span className="small faint mono">
                  {sim.metrics ? `${(sim.metrics.cycles / 1_000_000).toFixed(2)} M ciclos · ${(sim.metrics.simTimeUs / 1_000_000).toFixed(2)} s` : 'sem execução'}
                </span>
                <button
                  className="icon-btn"
                  onClick={() => useLab.getState().updateLayoutLocal({ bottomCollapsed: !currentLayout?.bottomCollapsed })}
                  aria-label={currentLayout?.bottomCollapsed ? 'Expandir painel' : 'Recolher painel'}
                  title={currentLayout?.bottomCollapsed ? 'Expandir painel' : 'Recolher painel'}
                >
                  <ChevronDown size={14} style={{ transform: currentLayout?.bottomCollapsed ? 'rotate(180deg)' : undefined }} />
                </button>
              </div>
            </div>
            {!currentLayout?.bottomCollapsed ? (
              <div className="lab-bottom-body">
                {bottomTab === 'console' ? <ConsolePanel lines={sim.consoleLines} compile={compileResult} onClear={sim.clearConsole} /> : null}
                {bottomTab === 'serial' ? (
                  <SerialPanel
                    chunks={sim.serial}
                    onSend={sim.sendSerialLine}
                    onClear={sim.clearSerial}
                    disabled={!simActive}
                    baud={sim.hello?.serialBaud ?? project.simulation.serialBaud}
                  />
                ) : null}
                {bottomTab === 'scope' ? <ScopePanel history={sim.voltageHistory} labels={sim.voltageLabels} version={sim.voltageVersion} active={simActive} /> : null}
                {bottomTab === 'bluetooth' ? (
                  <BluetoothPanel
                    modules={bluetoothModules}
                    logs={sim.bluetoothLog}
                    disabled={!simActive}
                    onCommand={(instanceId, action, text) => sim.sendBluetooth(instanceId, action, text)}
                    onClear={sim.clearBluetooth}
                  />
                ) : null}
                {bottomTab === 'logic' ? <LogicPanel samples={sim.digital} version={sim.digitalVersion} active={simActive} /> : null}
                {bottomTab === 'problems' ? (
                  <ProblemsPanel issues={issues} counts={counts} compile={compileResult} onSelectPin={(ref) => useLab.getState().selectInstance(ref.instanceId)} />
                ) : null}
              </div>
            ) : null}
          </div>
        </section>

        <aside className={`lab-right ${rightOpen ? 'is-open' : 'is-closed'}`} aria-label="Inspetor de propriedades">
          <Inspector
            project={project}
            selection={selection?.kind === 'instance' || selection?.kind === 'wire' ? selection : selection?.kind === 'pin' ? { kind: 'instance', id: selection.instanceId } : null}
            pendingPin={pendingPin}
            readOnly={readOnly}
            runtime={selectedRuntime}
            simState={sim.status}
            onMove={(position) => selectedId && useLab.getState().moveInstance(selectedId, position)}
            onRotate={() => selectedId && useLab.getState().rotateInstance(selectedId)}
            onProperty={(propertyId, value) => {
              if (!selectedId) return;
              useLab.getState().updateProperties(selectedId, { [propertyId]: value });
              if (simActive) sim.setComponentInput(selectedId, propertyId, value);
            }}
            onDuplicate={() => selectedId && useLab.getState().duplicateInstance(selectedId)}
            onDelete={removeSelection}
            onStartWire={handlePinClick}
            onPressButton={(pressed) => selectedId && onButton(selectedId, pressed)}
            onSimInput={(key, value) => selectedId && sim.setComponentInput(selectedId, key, value)}
            onOpenBluetooth={() => useLab.getState().updateLayoutLocal({ bottomTab: 'bluetooth', bottomCollapsed: false })}
          />
        </aside>
      </div>

      <Modal
        open={Boolean(conflict)}
        onClose={() => setConflict(null)}
        title="Conflito de versão"
        description="O projeto foi alterado em outra aba ou sessão enquanto você editava."
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setConflict(null)}>
              Continuar editando
            </button>
            <button className="btn" onClick={() => resolveConflict('server')}>
              Usar versão do servidor
            </button>
            <button className="btn btn-primary" onClick={() => resolveConflict('mine')}>
              Manter minha versão
            </button>
          </>
        }
      >
        <div className="notice warn">
          <CircleAlert size={15} />
          <span>
            Servidor: versão <strong>{conflict?.version}</strong>, atualizada {relativeTime(conflict?.updatedAt)}. Seu documento local tem{' '}
            <strong>{project.version}</strong>. “Manter minha versão” sobrescreve a revisão do servidor sem mesclar.
          </span>
        </div>
      </Modal>

      <Modal
        open={newFileOpen}
        onClose={() => {
          setNewFileOpen(false);
          setNewFileError(null);
        }}
        title="Novo arquivo de firmware"
        description="Todos os .cpp/.h da pasta do esboço são compilados pelo arduino-cli."
        footer={
          <>
            <button className="btn btn-ghost" onClick={() => setNewFileOpen(false)}>
              Cancelar
            </button>
            <button className="btn btn-primary" onClick={addFile}>
              <Plus size={14} /> Criar arquivo
            </button>
          </>
        }
      >
        {newFileError ? <div className="auth-error">{newFileError}</div> : null}
        <div className="field">
          <label htmlFor="new-file-name">Nome do arquivo</label>
          <input
            id="new-file-name"
            className="input mono"
            value={newFileName}
            onChange={(event) => setNewFileName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') addFile();
            }}
            placeholder="helper.h"
          />
          <div className="field-hint">Apenas letras, números, ponto, hífen e sublinhado. Extensões aceitas: .ino, .h, .hpp, .cpp, .c.</div>
        </div>
      </Modal>

      <Modal
        open={capsOpen}
        onClose={() => setCapsOpen(false)}
        title="Capacidades reais deste servidor"
        description="Diagnóstico lido agora, sem cache de marketing."
        size="lg"
      >
        {capabilities ? (
          <div className="status-list">
            <div className="status-row">
              <StatusDot kind={capabilities.toolchain.cli.installed ? 'ok' : 'err'} />
              <span>
                <strong>arduino-cli</strong> {capabilities.toolchain.cli.installed ? capabilities.toolchain.cli.version : 'não encontrado'}
                <span className="faint mono" style={{ display: 'block', fontSize: 10.5 }}>
                  {capabilities.toolchain.cli.path ?? '—'}
                </span>
              </span>
            </div>
            <div className="status-row">
              <StatusDot kind={capabilities.toolchain.core.installed ? 'ok' : 'err'} />
              <span>
                <strong>Núcleo AVR</strong> {capabilities.toolchain.core.installed ? capabilities.toolchain.core.version : 'ausente'}
              </span>
            </div>
            <div className="status-row">
              <StatusDot kind={capabilities.toolchain.sandbox.bubblewrap ? 'ok' : 'warn'} />
              <span>
                <strong>Isolamento</strong> {capabilities.toolchain.sandbox.description}
              </span>
            </div>
            <div className="status-row">
              <StatusDot kind="ok" />
              <span>
                <strong>Simulação</strong> {capabilities.simulation.engine} · {capabilities.simulation.mcu} · {(capabilities.simulation.clockHz / 1_000_000).toFixed(0)} MHz
              </span>
            </div>
            <div className="status-row">
              <StatusDot kind={capabilities.toolchain.libraries.indexAvailable ? 'ok' : 'warn'} />
              <span>
                <strong>Bibliotecas</strong> {capabilities.toolchain.libraries.note}
              </span>
            </div>
            <div className="small faint">Não emulado: {capabilities.simulation.notEmulated.join('; ')}.</div>
          </div>
        ) : (
          <Spinner label="Lendo capacidades…" />
        )}
      </Modal>
    </div>
  );
}
