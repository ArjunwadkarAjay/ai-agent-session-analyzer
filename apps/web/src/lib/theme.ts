import { create } from 'zustand';

export type ThemeMode = 'light' | 'dark' | 'system';
export type Accent = 'graphite' | 'teal' | 'blue' | 'amber' | 'rose' | 'violet';
export type Density = 'compact' | 'default' | 'round';

export const ACCENTS: { id: Accent; swatch: string }[] = [
  { id: 'graphite', swatch: '#27272a' },
  { id: 'teal', swatch: '#0f766e' },
  { id: 'blue', swatch: '#2563eb' },
  { id: 'amber', swatch: '#d97706' },
  { id: 'rose', swatch: '#e11d48' },
  { id: 'violet', swatch: '#7c3aed' },
];

export const RADII: Record<Density, string> = { compact: '6px', default: '10px', round: '14px' };

const read = <T extends string>(k: string, fallback: T, allowed: readonly string[]): T => {
  try {
    const v = localStorage.getItem(k);
    return v && allowed.includes(v) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* ignore */
  }
};

const mql = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function apply(mode: ThemeMode, accent: Accent, density: Density) {
  const root = document.documentElement;
  const dark = mode === 'dark' || (mode === 'system' && !!mql?.matches);
  root.classList.toggle('dark', dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
  if (accent === 'graphite') root.removeAttribute('data-accent');
  else root.setAttribute('data-accent', accent);
  root.style.setProperty('--radius', RADII[density]);
}

interface Appearance {
  mode: ThemeMode;
  accent: Accent;
  density: Density;
  dark: boolean;
  setMode(m: ThemeMode): void;
  setAccent(a: Accent): void;
  setDensity(d: Density): void;
  toggleDark(): void;
}

export const useAppearance = create<Appearance>((set, get) => {
  const mode = read<ThemeMode>('asa-theme', 'system', ['light', 'dark', 'system']);
  const accent = read<Accent>('asa-accent', 'graphite', ACCENTS.map((a) => a.id));
  const density = read<Density>('asa-density', 'default', ['compact', 'default', 'round']);
  if (typeof document !== 'undefined') apply(mode, accent, density);
  mql?.addEventListener('change', () => {
    const s = get();
    apply(s.mode, s.accent, s.density);
    set({ dark: document.documentElement.classList.contains('dark') });
  });
  const update = (p: Partial<Pick<Appearance, 'mode' | 'accent' | 'density'>>) => {
    const next = { ...get(), ...p };
    apply(next.mode, next.accent, next.density);
    if (p.mode) write('asa-theme', p.mode);
    if (p.accent) write('asa-accent', p.accent);
    if (p.density) write('asa-density', p.density);
    set({ ...p, dark: document.documentElement.classList.contains('dark') });
  };
  return {
    mode,
    accent,
    density,
    dark: typeof document !== 'undefined' && document.documentElement.classList.contains('dark'),
    setMode: (m) => update({ mode: m }),
    setAccent: (a) => update({ accent: a }),
    setDensity: (d) => update({ density: d }),
    toggleDark: () => update({ mode: get().dark ? 'light' : 'dark' }),
  };
});
