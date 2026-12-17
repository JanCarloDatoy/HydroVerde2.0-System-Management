import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { getItem, setItem } from './storage';
import { isLettuceProfileId, type LettuceProfileId } from './lettuceProfiles';

const PROFILE_STORAGE_KEY = 'hydroverde.lettuceProfile';

type CropProfileContextValue = {
  profileId: LettuceProfileId;
  loading: boolean;
  error: string | null;
  selectProfile: (profileId: LettuceProfileId) => Promise<void>;
};

const CropProfileContext = createContext<CropProfileContextValue | null>(null);

export function CropProfileProvider({ children }: { children: ReactNode }) {
  const [profileId, setProfileId] = useState<LettuceProfileId>('romaine');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getItem(PROFILE_STORAGE_KEY)
      .then((savedProfile) => {
        if (active && savedProfile && isLettuceProfileId(savedProfile)) {
          setProfileId(savedProfile);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Unable to load saved crop profile.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const selectProfile = useCallback(async (nextProfileId: LettuceProfileId) => {
    await setItem(PROFILE_STORAGE_KEY, nextProfileId);
    setProfileId(nextProfileId);
    setError(null);
  }, []);

  const value = useMemo(
    () => ({ profileId, loading, error, selectProfile }),
    [profileId, loading, error, selectProfile],
  );

  return <CropProfileContext.Provider value={value}>{children}</CropProfileContext.Provider>;
}

export function useCropProfile() {
  const context = useContext(CropProfileContext);
  if (!context) {
    throw new Error('useCropProfile must be used within a CropProfileProvider.');
  }
  return context;
}
