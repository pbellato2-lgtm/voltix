import { useEffect, useState } from 'react';
import {
  Check,
  CircleUserRound,
  Laptop,
  Monitor,
  Moon,
  Palette,
  Save,
  Sun,
  TerminalSquare,
  Wrench,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Capabilities } from '../lib/types';
import { useProfile } from '../state/profile';
import { useTheme } from '../state/theme';
import { useToast } from '../state/toast';
import { Spinner, StatusDot } from '../components/ui';

type Tab = 'perfil' | 'aparencia' | 'ambiente' | 'sobre';

const TABS: Array<{ id: Tab; label: string; icon: typeof CircleUserRound }> = [
  { id: 'perfil', label: 'Bancada', icon: CircleUserRound },
  { id: 'aparencia', label: 'Aparência', icon: Palette },
  { id: 'ambiente', label: 'Toolchain e runtime', icon: Wrench },
  { id: 'sobre', label: 'Sobre', icon: TerminalSquare },
];

export function SettingsPage() {
  const { profile, updateProfile } = useProfile();
  const theme = useTheme();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('perfil');
  const [name, setName] = useState(profile?.name ?? '');
  const [experience, setExperience] = useState(profile?.experience ?? 'beginner');
  const [busy, setBusy] = useState(false);
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);

  useEffect(() => {
    setName(profile?.name ?? '');
    setExperience(profile?.experience ?? 'beginner');
  }, [profile?.name, profile?.experience]);

  useEffect(() => {
    void api.get<Capabilities>('/api/system/capabilities').then(setCapabilities).catch(() => setCapabilities(null));
  }, []);

  const saveProfile = async () => {
    setBusy(true);
    try {
      await updateProfile({ name: name.trim(), experience: experience as 'beginner' | 'advanced' });
      toast.success('Preferências salvas.');
    } catch (error) {
      toast.error('Não foi possível salvar', error instanceof Error ? error.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Bancada local, sem conta</div>
          <h1>Configurações</h1>
          <p>Preferências desta instalação e o estado real do toolchain que compila seus sketches.</p>
        </div>
      </div>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Seções de configuração">
          {TABS.map((item) => (
            <button key={item.id} className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)} aria-current={tab === item.id ? 'page' : undefined}>
              {item.label}
            </button>
          ))}
        </nav>
        <div className="settings-section">
          {tab === 'perfil' ? (
            <div className="card settings-card">
              <h2>Bancada</h2>
              <p>O nome aparece na dashboard. Não há e-mail, senha ou sessão: todo acesso é a esta bancada local.</p>
              <div className="divider" />
              <div style={{ display: 'grid', gap: 14, maxWidth: 520 }}>
                <div className="field">
                  <label htmlFor="profile-name">Nome da bancada</label>
                  <input id="profile-name" className="input" value={name} onChange={(event) => setName(event.target.value)} />
                </div>
                <div className="field">
                  <span className="field-label">Nível de experiência</span>
                  <div className="segmented" style={{ alignSelf: 'start' }}>
                    <button className={experience === 'beginner' ? 'active' : ''} onClick={() => setExperience('beginner')}>
                      Iniciante
                    </button>
                    <button className={experience === 'advanced' ? 'active' : ''} onClick={() => setExperience('advanced')}>
                      Avançado
                    </button>
                  </div>
                  <span className="field-hint">Ajusta apenas as dicas da interface.</span>
                </div>
                <div>
                  <button className="btn btn-primary" onClick={() => void saveProfile()} disabled={busy || !name.trim()}>
                    {busy ? <Spinner /> : <Save size={14} />} Salvar preferências
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'aparencia' ? (
            <div className="card settings-card">
              <h2>Aparência</h2>
              <p>O tema é aplicado a toda a interface, inclusive editor e gráficos.</p>
              <div className="divider" />
              <div className="choice-grid" style={{ marginTop: 0 }}>
                {[
                  { id: 'light' as const, title: 'Claro', description: 'Padrão do VOLTIX. Papel quente e alto contraste.', icon: Sun },
                  { id: 'dark' as const, title: 'Escuro', description: 'Bancada noturna, com contraste recalibrado.', icon: Moon },
                  { id: 'system' as const, title: 'Seguir o sistema', description: 'Usa a preferência do sistema operacional.', icon: Monitor },
                ].map((option) => (
                  <button key={option.id} className={`choice-card ${theme.choice === option.id ? 'selected' : ''}`} onClick={() => theme.setChoice(option.id)}>
                    <span className="choice-icon">
                      <option.icon size={16} />
                    </span>
                    <span>
                      <h3>{option.title}</h3>
                      <p>{option.description}</p>
                    </span>
                    {theme.choice === option.id ? <Check size={15} style={{ marginLeft: 'auto', color: 'var(--accent)' }} /> : null}
                  </button>
                ))}
              </div>
              <div className="divider" />
              <div className="field" style={{ maxWidth: 360 }}>
                <label>Tema do editor</label>
                <select
                  className="select"
                  value={profile?.editorTheme ?? 'voltix-light'}
                  onChange={(event) => void updateProfile({ editorTheme: event.target.value as 'voltix-light' | 'voltix-dark' }).catch(() => toast.error('Falha ao salvar tema do editor'))}
                >
                  <option value="voltix-light">VOLTIX Light</option>
                  <option value="voltix-dark">VOLTIX Dark</option>
                </select>
                <span className="field-hint">O editor usa o mesmo tema da interface quando o laboratório é aberto.</span>
              </div>
            </div>
          ) : null}

          {tab === 'ambiente' ? (
            <div className="card settings-card">
              <h2>Toolchain e runtime</h2>
              <p>Diagnóstico lido do servidor neste momento — sem cache de marketing.</p>
              <div className="divider" />
              {capabilities ? (
                <>
                  <div className="status-list">
                    <div className="status-row">
                      <StatusDot kind={capabilities.toolchain.cli.installed ? 'ok' : 'err'} />
                      <span>
                        <strong>arduino-cli</strong> {capabilities.toolchain.cli.installed ? `v${capabilities.toolchain.cli.version ?? '?'}` : 'não encontrado'}
                        <span className="faint mono" style={{ display: 'block', fontSize: 10.5 }}>
                          {capabilities.toolchain.cli.path ?? '—'}
                        </span>
                      </span>
                    </div>
                    <div className="status-row">
                      <StatusDot kind={capabilities.toolchain.core.installed ? 'ok' : 'err'} />
                      <span>
                        <strong>Núcleo arduino:avr</strong> {capabilities.toolchain.core.installed ? capabilities.toolchain.core.version : 'não instalado'}
                        <span className="faint mono" style={{ display: 'block', fontSize: 10.5 }}>
                          {capabilities.toolchain.core.path}
                        </span>
                      </span>
                    </div>
                    <div className="status-row">
                      <StatusDot kind={capabilities.toolchain.sandbox.bubblewrap ? 'ok' : 'warn'} />
                      <span>
                        <strong>Isolamento</strong> {capabilities.toolchain.sandbox.bubblewrap ? 'bubblewrap ativo' : 'processo local'}
                        <span className="faint" style={{ display: 'block', fontSize: 11 }}>
                          {capabilities.toolchain.sandbox.description}
                        </span>
                      </span>
                    </div>
                    <div className="status-row">
                      <StatusDot kind={capabilities.toolchain.libraries.indexAvailable ? 'ok' : 'warn'} />
                      <span>
                        <strong>Índice de bibliotecas</strong> {capabilities.toolchain.libraries.note}
                      </span>
                    </div>
                    <div className="status-row">
                      <StatusDot kind="ok" />
                      <span>
                        <strong>Simulação</strong> {capabilities.simulation.engine} · {capabilities.simulation.mcu} · {(capabilities.simulation.clockHz / 1_000_000).toFixed(0)} MHz
                        <span className="faint" style={{ display: 'block', fontSize: 11 }}>
                          Não emulado: {capabilities.simulation.notEmulated.join('; ')}
                        </span>
                      </span>
                    </div>
                  </div>
                  <div className="divider" />
                  <div className="kv-list" style={{ maxWidth: 480 }}>
                    <div className="kv">
                      <dt>Limite de compilação</dt>
                      <dd className="mono">{capabilities.compile.timeoutMs / 1000}s</dd>
                    </div>
                    <div className="kv">
                      <dt>Placas integradas</dt>
                      <dd>{capabilities.boards.integrated.map((b) => b.name).join(', ')}</dd>
                    </div>
                    <div className="kv">
                      <dt>Placas catalogadas</dt>
                      <dd>{capabilities.boards.cataloged} sem runtime</dd>
                    </div>
                    <div className="kv">
                      <dt>Solver</dt>
                      <dd>{capabilities.platform.solver}</dd>
                    </div>
                  </div>
                </>
              ) : (
                <Spinner label="Lendo capacidades do servidor…" />
              )}
            </div>
          ) : null}

          {tab === 'sobre' ? (
            <div className="card settings-card">
              <h2>Sobre o VOLTIX</h2>
              <p>Plataforma de engenharia eletrônica com circuito 3D, netlist, compilação AVR e simulação. Versão 0.1.0, código aberto sob MIT.</p>
              <div className="divider" />
              <dl className="kv-list" style={{ maxWidth: 540 }}>
                <div className="kv">
                  <dt>Frontend</dt>
                  <dd>React 19 · Vite · Three.js / R3F · Monaco</dd>
                </div>
                <div className="kv">
                  <dt>Backend</dt>
                  <dd>Fastify 5 · node:sqlite · zod</dd>
                </div>
                <div className="kv">
                  <dt>Domínio</dt>
                  <dd>@voltix/core (netlist, regras, serialização)</dd>
                </div>
                <div className="kv">
                  <dt>Simulação</dt>
                  <dd>@voltix/sim · avr8js · solver MNA DC</dd>
                </div>
                <div className="kv">
                  <dt>Formato de projeto</dt>
                  <dd className="mono">voltix-project v1</dd>
                </div>
                <div className="kv">
                  <dt>Geometria 3D</dt>
                  <dd>Original e procedural, cotas documentadas</dd>
                </div>
                <div className="kv">
                  <dt>Licenças</dt>
                  <dd>MIT (código) · atribuições em ATTRIBUTION.md</dd>
                </div>
              </dl>
              <div className="divider" />
              <div className="notice">
                <Laptop size={15} />
                <span>
                  Bancada local sem login. O banco SQLite e os artefatos ficam em <code>data/</code>. O relatório em <code>TEST-REPORT.md</code> descreve
                  exatamente o que foi verificado.
                </span>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
