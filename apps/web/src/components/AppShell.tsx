import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  ChevronDown,
  CircuitBoard,
  FolderKanban,
  HelpCircle,
  LayoutGrid,
  Menu,
  Moon,
  Settings,
  Sun,
  Usb,
  UserRound,
  X,
} from 'lucide-react';
import { Logo } from './Logo';
import { useProfile } from '../state/profile';
import { useTheme } from '../state/theme';
import { initials } from '../lib/format';

const NAV = [
  { to: '/', label: 'Projetos', icon: FolderKanban, end: true },
  { to: '/catalog', label: 'Catálogo', icon: LayoutGrid },
  { to: '/usb', label: 'Laboratório USB', icon: Usb },
  { to: '/guides', label: 'Aprender', icon: BookOpen },
  { to: '/settings', label: 'Configurações', icon: Settings },
];

export function AppShell() {
  const { profile } = useProfile();
  const { resolved, setChoice } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMenuOpen(false);
    setMobileNav(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);

  const crumbs = (() => {
    if (location.pathname.startsWith('/catalog')) return ['Catálogo'];
    if (location.pathname.startsWith('/usb')) return ['Laboratório USB'];
    if (location.pathname.startsWith('/guides')) return ['Aprender'];
    if (location.pathname.startsWith('/settings')) return ['Configurações'];
    return ['Projetos'];
  })();

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Pular para o conteúdo
      </a>
      <aside className="sidebar" aria-label="Navegação principal">
        <div className="sidebar-head">
          <Logo />
        </div>
        <nav className="sidebar-nav">
          <div className="nav-label">Bancada</div>
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <item.icon aria-hidden />
              <span>{item.label}</span>
            </NavLink>
          ))}
          <div className="nav-label">Referência</div>
          <NavLink to="/catalog?tab=boards" className="nav-item">
            <CircuitBoard aria-hidden />
            <span>Placas</span>
          </NavLink>
          <NavLink to="/catalog?tab=components" className="nav-item">
            <LayoutGrid aria-hidden />
            <span>Componentes</span>
          </NavLink>
          <div className="sidebar-note">
            <strong>Suporte verificado:</strong> Uno R3 e Nano compilam e executam. Outras 18 placas são catálogo honesto, sem simulação falsa.
          </div>
        </nav>
        <div className="sidebar-foot">
          <button className="user-chip" onClick={() => setMenuOpen((v) => !v)} aria-haspopup="menu" aria-expanded={menuOpen}>
            <span className="avatar">{profile ? initials(profile.name) : 'VX'}</span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="user-name">{profile?.name ?? 'Bancada local'}</div>
              <div className="user-email">bancada local · sem login</div>
            </div>
            <ChevronDown size={14} aria-hidden style={{ color: 'var(--faint)' }} />
          </button>
          {menuOpen ? (
            <div className="menu" style={{ bottom: 62, left: 12, right: 12 }} role="menu" ref={menuRef}>
              <button onClick={() => navigate('/settings')} role="menuitem">
                <UserRound /> Perfil e preferências
              </button>
              <button onClick={() => navigate('/onboarding')} role="menuitem">
                <HelpCircle /> Rever introdução
              </button>
            </div>
          ) : null}
        </div>
      </aside>

      <div className="main-col">
        <header className="topbar">
          <button className="icon-btn" onClick={() => setMobileNav((v) => !v)} aria-label="Abrir navegação" style={{ display: 'none' }}>
            {mobileNav ? <X /> : <Menu />}
          </button>
          <div className="topbar-crumbs">
            <span>VOLTIX</span>
            <span aria-hidden>/</span>
            <strong>{crumbs.join(' / ')}</strong>
          </div>
          <div className="topbar-actions">
            <a className="btn btn-ghost btn-sm" href="/catalog?tab=guides">
              <BookOpen /> Guias
            </a>
            <button
              className="icon-btn"
              onClick={() => setChoice(resolved === 'dark' ? 'light' : 'dark')}
              aria-label={resolved === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}
              title={resolved === 'dark' ? 'Tema claro' : 'Tema escuro'}
            >
              {resolved === 'dark' ? <Sun /> : <Moon />}
            </button>
          </div>
        </header>
        <main id="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
