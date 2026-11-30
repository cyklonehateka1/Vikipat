import { useEffect, useState } from 'react';
import { API_BASE } from './api';

export type PullUpPrice = {
  material: 'flexy' | 'pvc';
  level: 'complete' | 'print_fix' | 'machine_only';
  sizeCm: number;
  pricePesewas: number;
};

export const PULLUP_MATERIALS = { flexy: 'Flexy', pvc: 'PVC / Ashback' } as const;
export const PULLUP_LEVELS = {
  complete: { title: 'Complete', note: 'We design it, print it, machine it and fix it for you' },
  print_fix: { title: 'Printing and fixing', note: 'You send your own design. We print and fix it' },
  machine_only: { title: 'Machine only', note: 'You bring the printed banner. We machine it' },
} as const;

/** The pull-up banner price list, as the shop publishes it. */
export function usePullUps() {
  const [prices, setPrices] = useState<PullUpPrice[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    let alive = true;
    fetch(`${API_BASE}/catalog/pullups`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('unavailable'))))
      .then((data) => {
        if (!alive) return;
        setPrices(Array.isArray(data) ? data : []);
        setState('ready');
      })
      .catch(() => alive && setState('error'));
    return () => {
      alive = false;
    };
  }, []);
  return { prices, state };
}
