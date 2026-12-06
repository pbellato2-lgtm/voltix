import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import type { Profile } from '../lib/types';

interface ProfileContextValue {
  profile: Profile | null;
  loading: boolean;
  refresh: () => Promise<void>;
  updateProfile: (
    patch: Partial<Pick<Profile, 'name' | 'experience' | 'onboardingDone' | 'theme' | 'editorTheme' | 'locale'>>,
  ) => Promise<Profile>;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);

/** Perfil único da bancada local. Não há login, sessão ou conta. */
export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await api.get<{ profile: Profile }>('/api/profile');
      setProfile(data.profile);
    } catch (error) {
      console.warn('Não foi possível carregar o perfil local:', error);
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const updateProfile = useCallback(
    async (patch: Partial<Pick<Profile, 'name' | 'experience' | 'onboardingDone' | 'theme' | 'editorTheme' | 'locale'>>) => {
      const data = await api.patch<{ profile: Profile }>('/api/profile', patch);
      setProfile(data.profile);
      return data.profile;
    },
    [],
  );

  const value = useMemo(() => ({ profile, loading, refresh, updateProfile }), [profile, loading, refresh, updateProfile]);

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile(): ProfileContextValue {
  const context = useContext(ProfileContext);
  if (!context) throw new Error('useProfile precisa estar dentro de ProfileProvider.');
  return context;
}
