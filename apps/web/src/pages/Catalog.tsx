import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Box,
  CircuitBoard,
  Cpu,
  ExternalLink,
  Gauge,
  Info,
  Layers,
  LayoutGrid,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import type { BoardSummary, Capabilities, CatalogCategory, ComponentSummary } from '../lib/types';
import { useToast } from '../state/toast';
import { Modal, Spinner, SupportBadge } from '../components/ui';

type Tab = 'components' | 'boards' | 'guides';

function PartGlyph({ category }: { category: string }) {
  const name = category === 'lighting' ? 'led' : category === 'basic' ? 'resistor' : category === 'sensors' ? 'sensor' : category;
  if (name === 'led') {
    return (
      <svg viewBox="0 0 64 40" width="58" height="38" aria-hidden="true">
        <path d="M12 30h8M44 30h8" stroke="#8b9099" strokeWidth="2" />
        <path d="M20 30V16a12 12 0 0 1 24 0v14" fill="#d63b32" fillOpacity="0.18" stroke="#c73a31" strokeWidth="1.5" />
        <path d="M26 30V18a6 6 0 0 1 12 0v12" fill="#ff6a5e" fillOpacity="0.5" />
        <circle cx="32" cy="16" r="4" fill="#ffd2ad" opacity="0.8" />
      </svg>
    );
  }
  if (name === 'resistor') {
    return (
      <svg viewBox="0 0 64 40" width="58" height="38" aria-hidden="true">
        <path d="M4 20h12M48 20h12" stroke="#8b9099" strokeWidth="2" />
        <rect x="14" y="13" width="36" height="14" rx="5" fill="#d9c7a3" stroke="#b8a47d" />
        <rect x="22" y="13" width="4" height="14" fill="#7a4a24" />
        <rect x="29" y="13" width="4" height="14" fill="#111" />
        <rect x="36" y="13" width="4" height="14" fill="#b23a2e" />
        <rect x="43" y="13" width="3" height="14" fill="#c9a227" />
      </svg>
    );
  }
  if (name === 'sensor') {
    return (
      <svg viewBox="0 0 64 40" width="58" height="38" aria-hidden="true">
        <rect x="14" y="10" width="36" height="22" rx="3" fill="#1f6b52" stroke="#144d3a" />
        <circle cx="24" cy="21" r="5" fill="#c7ccd4" stroke="#8d949e" />
        <circle cx="40" cy="21" r="5" fill="#c7ccd4" stroke="#8d949e" />
        <path d="M50 12l8-4M50 28l8 4" stroke="#8b9099" strokeWidth="1.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 40" width="58" height="38" aria-hidden="true">
      <rect x="10" y="8" width="44" height="24" rx="3" fill="#1b2330" />
      <g fill="#c9a227">
        <rect x="16" y="14" width="8" height="2" />
        <rect x="16" y="24" width="8" height="2" />
        <rect x="40" y="14" width="8" height="2" />
        <rect x="40" y="24" width="8" height="2" />
      </g>
      <rect x="27" y="14" width="10" height="12" rx="1" fill="#3b4657" />
    </svg>
  );
}

export function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = (searchParams.get('tab') as Tab) || 'components';
  const [components, setComponents] = useState<ComponentSummary[]>([]);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [category, setCategory] = useState<string>('');
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState<ComponentSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [usingBoard, setUsingBoard] = useState<string | null>(null);
  const toast = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    setLoading(true);
    const url = `/api/catalog/components${api.qs({ category, q: query })}`;
    void api
      .get<{ components: ComponentSummary[] }>(url)
      .then((data) => setComponents(data.components))
      .catch(() => toast.error('Catálogo indisponível'))
      .finally(() => setLoading(false));
  }, [category, query, toast]);

  useEffect(() => {
    void api.get<{ categories: CatalogCategory[] }>('/api/catalog/categories').then((data) => setCategories(data.categories));
    void api.get<{ boards: BoardSummary[] }>('/api/catalog/boards').then((data) => setBoards(data.boards));
    void api.get<Capabilities>('/api/system/capabilities').then(setCapabilities);
  }, []);

  const setTab = (next: Tab) => {
    setSearchParams(next === 'components' ? {} : { tab: next });
  };

  const boardSections = useMemo(() => {
    const integrated = boards.filter((b) => b.supportTier === 'integrated');
    const cataloged = boards.filter((b) => b.supportTier !== 'integrated');
    return { integrated, cataloged };
  }, [boards]);

  const useBoard = async (board: BoardSummary) => {
    setUsingBoard(board.id);
    try {
      const result = await api.post<{ project: { id: string } }>('/api/projects', {
        name: `Projeto ${board.name}`,
        boardId: board.id,
        templateId: board.supportTier === 'integrated' ? 'led-externo' : undefined,
      });
      toast.success('Projeto criado.', `${board.name} selecionada.`);
      navigate(`/lab/${result.project.id}`);
    } catch (error) {
      toast.error('Não foi possível criar o projeto', error instanceof Error ? error.message : undefined);
    } finally {
      setUsingBoard(null);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Referência técnica</div>
          <h1>Catálogo</h1>
          <p>
            Peças e placas com nível de suporte explícito. “Compila + simula” significa firmware real, HEX validado e execução avr8js; “apenas
            catálogo” significa que ainda não há runtime — sem simulação fingida.
          </p>
        </div>
        <div className="page-head-actions">
          <div className="segmented">
            <button className={tab === 'components' ? 'active' : ''} onClick={() => setTab('components')} aria-pressed={tab === 'components'}>
              <LayoutGrid size={13} /> Componentes
            </button>
            <button className={tab === 'boards' ? 'active' : ''} onClick={() => setTab('boards')} aria-pressed={tab === 'boards'}>
              <CircuitBoard size={13} /> Placas
            </button>
            <button className={tab === 'guides' ? 'active' : ''} onClick={() => setTab('guides')} aria-pressed={tab === 'guides'}>
              <BookOpen size={13} /> Guias
            </button>
          </div>
        </div>
      </div>

      {tab === 'components' ? (
        <>
          <div className="catalog-toolbar">
            <div className="input-group">
              <Search />
              <input className="input" placeholder="Buscar por nome, modelo ou tag…" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Buscar componente" />
            </div>
            <div className="chip-row">
              <button className={`chip ${category === '' ? 'active' : ''}`} onClick={() => setCategory('')}>
                Todas <span className="chip-count">{components.length}</span>
              </button>
              {categories.map((item) => (
                <button key={item.id} className={`chip ${category === item.id ? 'active' : ''}`} onClick={() => setCategory(item.id)}>
                  {item.label} <span className="chip-count">{item.count}</span>
                </button>
              ))}
            </div>
          </div>
          {loading ? (
            <div className="catalog-grid">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div className="project-card-skeleton" style={{ height: 148 }} key={i} />
              ))}
            </div>
          ) : components.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">
                <Search size={20} />
              </div>
              <h3>Nada encontrado</h3>
              <p className="small">Ajuste a busca ou selecione outra categoria.</p>
            </div>
          ) : (
            <div className="catalog-grid">
              {components.map((part) => (
                <button className="part-card" key={part.id} onClick={() => setDetail(part)}>
                  <div className="part-thumb">
                    <PartGlyph category={part.category} />
                  </div>
                  <div className="part-name">{part.name}</div>
                  <div className="part-meta">
                    {part.subcategory} · {part.pinCount} pinos
                  </div>
                  <p>{part.description}</p>
                  <div className="part-foot">
                    {part.support.behavioral ? <span className="badge badge-success">Simula</span> : part.support.visual ? <span className="badge">Visual</span> : null}
                    {part.support.rules ? <span className="badge">Regras</span> : null}
                    {part.simulationModel === 'none' ? <span className="badge badge-warn">Modelo elétrico simples</span> : null}
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      ) : null}

      {tab === 'boards' ? (
        <>
          {capabilities ? (
            <div className="notice info" style={{ marginBottom: 16 }}>
              <ShieldCheck size={15} />
              <div>
                <strong>{capabilities.boards.integrated.length} placas integradas</strong> ({capabilities.boards.integrated.map((b) => b.name).join(', ')}) e{' '}
                <strong>{capabilities.boards.cataloged} catalogadas</strong> sem runtime. A pinagem verificada da Uno R3 e da Nano foi modelada pino a
                pino; as demais servem para consulta técnica e montagem visual.
              </div>
            </div>
          ) : null}
          <div className="section-head">
            <h2>Placas com execução real</h2>
            <span className="badge badge-success">avr8js · ATmega328P</span>
          </div>
          <div className="board-grid">
            {boardSections.integrated.map((board) => (
              <BoardCard key={board.id} board={board} onUse={() => void useBoard(board)} busy={usingBoard === board.id} />
            ))}
          </div>
          <div className="section-head">
            <h2>Catálogo técnico</h2>
            <span className="badge">sem suporte de execução</span>
          </div>
          <div className="board-grid">
            {boardSections.cataloged.map((board) => (
              <BoardCard key={board.id} board={board} cataloged onUse={() => void useBoard(board)} busy={usingBoard === board.id} />
            ))}
          </div>
        </>
      ) : null}

      {tab === 'guides' ? <CatalogGuides onNavigate={navigate} /> : null}

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.name ?? ''} description={detail ? `${detail.manufacturer} · ${detail.model}` : ''} size="lg">
        {detail ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 220px', gap: 22 }}>
            <div>
              <div className="part-thumb" style={{ height: 150, marginBottom: 16 }}>
                <PartGlyph category={detail.category} />
              </div>
              <p className="small" style={{ lineHeight: 1.65 }}>
                {detail.description}
              </p>
              <div className="divider" />
              <h3 style={{ marginBottom: 8 }}>Pinagem ({detail.pinCount})</h3>
              <div className="chip-row">
                {Array.from({ length: detail.pinCount }).map((_, index) => (
                  <span className="badge mono" key={index}>
                    pino {index + 1}
                  </span>
                ))}
              </div>
              <div className="divider" />
              <h3 style={{ marginBottom: 8 }}>Suporte neste ambiente</h3>
              <div className="status-list">
                <SupportRow label="Modelo 3D procedural" ok={detail.support.visual} />
                <SupportRow label="Netlist e regras elétricas" ok={detail.support.logical && detail.support.rules} />
                <SupportRow label="Comportamento na simulação" ok={detail.support.behavioral} note={detail.support.behavioral ? undefined : 'Modelo elétrico básico/no-op'} />
                <SupportRow label="Compilação de firmware" ok={detail.support.compile} note="A placa determina o toolchain" />
                <SupportRow label="Execução de firmware" ok={detail.support.execute} note="A placa determina o runtime" />
              </div>
              <div className="notice warn" style={{ marginTop: 14 }}>
                <Info size={15} />
                <span>
                  Dimensões do modelo: {detail.dimensions.width} × {detail.dimensions.height} × {detail.dimensions.depth} mm. A geometria é original
                  do VOLTIX e documentada; nenhum CAD de fabricante foi usado.
                </span>
              </div>
            </div>
            <aside>
              <div className="card card-pad" style={{ padding: 14 }}>
                <div className="eyebrow" style={{ marginBottom: 10 }}>Especificações</div>
                <dl className="kv-list">
                  <div className="kv">
                    <dt>Categoria</dt>
                    <dd>{detail.category}</dd>
                  </div>
                  <div className="kv">
                    <dt>Subcategoria</dt>
                    <dd>{detail.subcategory}</dd>
                  </div>
                  <div className="kv">
                    <dt>Modelo</dt>
                    <dd className="mono" style={{ fontSize: 10.5 }}>{detail.model}</dd>
                  </div>
                  <div className="kv">
                    <dt>Modelo elétrico</dt>
                    <dd className="mono" style={{ fontSize: 10.5 }}>{detail.simulationModel}</dd>
                  </div>
                  <div className="kv">
                    <dt>Pinos</dt>
                    <dd>{detail.pinCount}</dd>
                  </div>
                  <div className="kv">
                    <dt>Dimensões</dt>
                    <dd className="mono" style={{ fontSize: 10.5 }}>
                      {detail.dimensions.width}×{detail.dimensions.height}×{detail.dimensions.depth}
                    </dd>
                  </div>
                </dl>
              </div>
              <div className="chip-row" style={{ marginTop: 12 }}>
                {detail.tags.map((tag) => (
                  <span className="badge" key={tag}>
                    {tag}
                  </span>
                ))}
              </div>
            </aside>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function SupportRow({ label, ok, note }: { label: string; ok: boolean; note?: string }) {
  return (
    <div className="status-row">
      <span className={`status-dot ${ok ? 'ok' : 'warn'}`} />
      <span>
        {label}
        {note ? <span className="faint"> — {note}</span> : null}
      </span>
    </div>
  );
}

function BoardCard({ board, cataloged, onUse, busy }: { board: BoardSummary; cataloged?: boolean; onUse: () => void; busy: boolean }) {
  return (
    <div className="board-card">
      <div className="board-card-head">
        <div className="board-chip">VOLTIX</div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <h3 style={{ fontSize: 14.5 }}>{board.name}</h3>
            <SupportBadge tier={board.supportTier} />
          </div>
          <div className="mono small muted" style={{ marginTop: 2 }}>
            {board.spec.mcu} · {board.spec.clockHz / 1_000_000} MHz · {board.family}
          </div>
          <p className="small muted" style={{ marginTop: 7, lineHeight: 1.5 }}>
            {board.description}
          </p>
        </div>
      </div>
      <div className="board-specs">
        <span>
          Flash <strong>{(board.spec.flashBytes / 1024).toFixed(0)} KB</strong>
        </span>
        <span>
          SRAM <strong>{(board.spec.sramBytes / 1024).toFixed(0)} KB</strong>
        </span>
        <span>
          GPIO <strong>{board.spec.gpioCount}</strong>
        </span>
        <span>
          ADC <strong>{board.spec.adcPins}</strong>
        </span>
        <span>
          Lógica <strong>{board.spec.logicVoltage} V</strong>
        </span>
        <span>
          Pinagem <strong>{board.pinoutStatus === 'verified' ? 'verificada' : 'pendente'}</strong>
        </span>
      </div>
      {board.engineeringNotes.length ? (
        <div className="board-notes">
          {board.engineeringNotes.slice(0, cataloged ? 1 : 2).map((note) => (
            <div key={note} style={{ display: 'flex', gap: 6 }}>
              <Info size={12} style={{ flex: 'none', marginTop: 2 }} /> {note}
            </div>
          ))}
        </div>
      ) : null}
      <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
        <button className="btn btn-sm" onClick={onUse} disabled={busy}>
          {busy ? <Spinner /> : <Plus size={13} />} Usar em novo projeto
        </button>
        {board.toolchain?.fqbn ? <span className="badge mono">{board.toolchain.fqbn}</span> : null}
      </div>
    </div>
  );
}

function CatalogGuides({ onNavigate }: { onNavigate: (path: string) => void }) {
  const guides = [
    {
      id: 'mvp',
      title: 'Do zero ao LED piscando (fluxo completo)',
      description: 'Montar, validar, compilar, executar, ouvir a serial e salvar. O roteiro que o TEST-REPORT usa como critério.',
      minutes: 10,
      to: '/guides',
    },
    {
      id: 'boards',
      title: 'Qual placa o VOLTIX realmente suporta',
      description: 'Uno R3 e Nano executam avr8js; as demais são catálogo. Entenda o que “compila + simula” garante.',
      minutes: 4,
      to: '/guides#placas',
    },
    {
      id: 'electrical',
      title: 'Como o solver elétrico decide o brilho do LED',
      description: 'MNA DC, diodo com tensão de joelho, pull-ups e por que um LED direto em 5 V é sinalizado como sobrecorrente.',
      minutes: 6,
      to: '/guides#solver',
    },
  ];
  return (
    <>
      <div className="notice info" style={{ marginBottom: 16 }}>
        <Sparkles size={15} />
        <span>
          Os guias são técnicos e assumem o comportamento implementado. Nada de “simulação aproximada” quando o modelo é estático: cada limitação está
          declarada.
        </span>
      </div>
      <div className="guide-list">
        {guides.map((guide, index) => (
          <button key={guide.id} className="guide-row" onClick={() => onNavigate(guide.to)} style={{ textAlign: 'left', cursor: 'pointer', border: '1px solid var(--line)' }}>
            <span className="guide-num mono">{String(index + 1).padStart(2, '0')}</span>
            <div>
              <h3>{guide.title}</h3>
              <p>{guide.description}</p>
            </div>
            <span className="badge">
              <Gauge size={11} /> {guide.minutes} min <ArrowRight size={11} />
            </span>
          </button>
        ))}
      </div>
      <div className="section-head">
        <h2>Biblioteca de firmware</h2>
        <span className="badge">exemplos compiláveis</span>
      </div>
      <div className="notice">
        <Layers size={15} />
        <span>
          Exemplos como blink, botão, PWM fade, eco serial e HC-SR04 estão disponíveis como ponto de partida ao criar um projeto. Eles compilam para
          Uno R3/Nano e usam apenas o núcleo AVR instalado.
        </span>
      </div>
    </>
  );
}

void Box;
void Cpu;
void ExternalLink;
void SlidersHorizontal;
void Zap;
