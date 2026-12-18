import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../config/api';
import { useAuth } from '../context/AuthContext';

const storageKey = (userId) => `warmthos_active_ngo_${userId}`;

export function useMyNgos() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['my-ngos', user?.userId],
    queryFn: async () => (await api.get('/auth/me/ngos')).data.ngos || [],
    enabled: !!user?.userId && user?.role === 'NGO',
    staleTime: 0,
    refetchInterval: 30000,
  });
}

export function useActiveNgo() {
  const { user } = useAuth();
  const query = useMyNgos();
  const ngos = query.data || [];
  const key = user?.userId ? storageKey(user.userId) : '';
  const [selectedId, setSelectedId] = useState(() => (key ? localStorage.getItem(key) || '' : ''));

  useEffect(() => {
    if (!key) return;
    setSelectedId(localStorage.getItem(key) || '');
  }, [key]);

  const ngoId = ngos.some((ngo) => ngo.ngoId === selectedId)
    ? selectedId
    : (ngos[0]?.ngoId || '');

  useEffect(() => {
    if (key && ngoId) localStorage.setItem(key, ngoId);
  }, [key, ngoId]);

  const setActiveNgoId = (nextNgoId) => {
    if (!key || !nextNgoId) return;
    localStorage.setItem(key, nextNgoId);
    setSelectedId(nextNgoId);
  };

  return {
    ngos,
    ngo: ngos.find((item) => item.ngoId === ngoId) || null,
    ngoId,
    setActiveNgoId,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error,
    refetch: query.refetch,
  };
}
