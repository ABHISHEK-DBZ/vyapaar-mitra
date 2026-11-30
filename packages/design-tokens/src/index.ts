export const lightTheme = {
  bg: '#F8F6F1',
  surface: '#FFFFFF',
  surfaceElevated: '#F2EFE9',
  surfaceSubtle: '#EFECE5',
  textPrimary: '#111827',
  textSecondary: '#4B5563',
  textMuted: '#6B7280',
  border: '#E5E1D8',
  borderStrong: '#D1CBC0',
  accent: '#047857',
  accentHover: '#065F46',
  accentSoft: '#ECFDF5',
  accentText: '#065F46',
  secondaryAccent: '#0F766E',
  success: '#059669',
  warning: '#D97706',
  danger: '#DC2626',
  info: '#0284C7',
} as const;

export const darkTheme = {
  bg: '#0E1114',
  surface: '#151A1F',
  surfaceElevated: '#1C2229',
  surfaceSubtle: '#222A32',
  textPrimary: '#F3F4F6',
  textSecondary: '#9CA3AF',
  textMuted: '#6B7280',
  border: '#262F38',
  borderStrong: '#34404C',
  accent: '#10B981',
  accentHover: '#059669',
  accentSoft: '#064E3B',
  accentText: '#6EE7B7',
  secondaryAccent: '#14B8A6',
  success: '#10B981',
  warning: '#F59E0B',
  danger: '#F43F5E',
  info: '#38BDF8',
} as const;

export const colors = {
  ink950: '#0F172A',
  ink800: '#1E293B',
  ink700: '#334155',
  ink500: '#64748B',
  ink300: '#CBD5E1',
  surfaceBg: lightTheme.bg,
  surfaceCard: lightTheme.surface,
  surfaceSubtle: lightTheme.surfaceSubtle,
  border: lightTheme.border,
  emerald600: '#059669',
  emerald700: '#047857',
  emerald50: '#ECFDF5',
  amber600: '#D97706',
  amber50: '#FFFBEB',
  rose600: '#E11D48',
  rose50: '#FFF1F2',
} as const;

export const typography = {
  uiFont: 'Manrope, Noto Sans Devanagari, system-ui, sans-serif',
  displayFont: 'Instrument Serif, Georgia, serif',
  monoFont: 'JetBrains Mono, ui-monospace, monospace',
} as const;

export const radii = {
  sm: '6px',
  md: '10px',
  lg: '14px',
  xl: '20px',
  full: '9999px',
} as const;

export const motion = {
  fastMs: 150,
  normalMs: 220,
  slowMs: 420,
  easeOut: [0.22, 1, 0.36, 1] as const,
} as const;
