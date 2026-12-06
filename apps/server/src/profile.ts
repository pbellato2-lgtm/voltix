import type { DatabaseSync } from 'node:sqlite';
import type { Profile } from './types.js';

/**
 * O VOLTIX é uma bancada local de usuário único. Não existem contas, senhas
 * nem sessões: todo request pertence a este perfil fixo.
 */
export const LOCAL_PROFILE_ID = 'local-bench';
const LOCAL_EMAIL = 'bancada@voltix.local';

interface ProfileRow {
  id: string;
  name: string;
  role: string;
  experience: string | null;
  theme: string;
  editor_theme: string;
  locale: string;
  onboarding_done: number;
  created_at: string;
}

export function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    name: row.name,
    role: row.role === 'admin' ? 'admin' : 'user',
    experience: row.experience === 'advanced' ? 'advanced' : row.experience === 'beginner' ? 'beginner' : null,
    theme: row.theme === 'dark' ? 'dark' : row.theme === 'light' ? 'light' : 'system',
    editorTheme: row.editor_theme === 'voltix-dark' ? 'voltix-dark' : 'voltix-light',
    locale: row.locale || 'pt-BR',
    onboardingDone: Boolean(row.onboarding_done),
    createdAt: row.created_at,
  };
}

/**
 * Garante o perfil local e adota projetos de versões anteriores (que tinham
 * login) para que nenhum trabalho existente desapareça ao abrir a bancada.
 */
export function ensureLocalProfile(db: DatabaseSync): Profile {
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(LOCAL_PROFILE_ID) as unknown as ProfileRow | undefined;
  if (!existing) {
    db.prepare(
      `INSERT INTO users (id, email, name, password_hash, password_salt, role, experience, theme, editor_theme, locale, onboarding_done, created_at)
       VALUES (?, ?, ?, '', '', 'admin', NULL, 'system', 'voltix-light', 'pt-BR', 1, ?)`,
    ).run(LOCAL_PROFILE_ID, LOCAL_EMAIL, 'Bancada local', new Date().toISOString());
  }

  // Dados antigos pertenciam a contas. A bancada agora é única.
  db.prepare('UPDATE projects SET owner_id = ? WHERE owner_id <> ?').run(LOCAL_PROFILE_ID, LOCAL_PROFILE_ID);
  db.prepare('UPDATE compile_runs SET user_id = ? WHERE user_id <> ?').run(LOCAL_PROFILE_ID, LOCAL_PROFILE_ID);
  db.prepare('DELETE FROM sessions').run();

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(LOCAL_PROFILE_ID) as unknown as ProfileRow;
  return toProfile(row);
}

export function loadLocalProfile(db: DatabaseSync): Profile {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(LOCAL_PROFILE_ID) as unknown as ProfileRow;
  return toProfile(row);
}

export function updateLocalProfile(
  db: DatabaseSync,
  patch: Partial<Pick<Profile, 'name' | 'experience' | 'onboardingDone' | 'theme' | 'editorTheme' | 'locale'>>,
): Profile {
  const current = db.prepare('SELECT * FROM users WHERE id = ?').get(LOCAL_PROFILE_ID) as unknown as ProfileRow;
  db.prepare(
    `UPDATE users SET name = ?, experience = ?, onboarding_done = ?, theme = ?, editor_theme = ?, locale = ? WHERE id = ?`,
  ).run(
    patch.name ?? current.name,
    patch.experience !== undefined ? patch.experience : current.experience,
    patch.onboardingDone !== undefined ? (patch.onboardingDone ? 1 : 0) : current.onboarding_done,
    patch.theme ?? current.theme,
    patch.editorTheme ?? current.editor_theme,
    patch.locale ?? current.locale,
    LOCAL_PROFILE_ID,
  );
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(LOCAL_PROFILE_ID) as unknown as ProfileRow;
  return toProfile(updated);
}
