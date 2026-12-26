export interface ThemeColors {
  background: string;
  surface: string;
  surfaceSecondary: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  accent: string;
  accentText: string;
  danger: string;
  success: string;
  warning: string;
}

export const lightColors: ThemeColors = {
  background: '#F9FAFB',
  surface: '#FFFFFF',
  surfaceSecondary: '#F3F4F6',
  text: '#111827',
  textSecondary: '#4B5563',
  textMuted: '#9CA3AF',
  border: '#E5E7EB',
  accent: '#111827',
  accentText: '#FFFFFF',
  danger: '#DC2626',
  success: '#16A34A',
  warning: '#D97706',
};

export const darkColors: ThemeColors = {
  background: '#0B0F19',
  surface: '#111827',
  surfaceSecondary: '#1F2937',
  text: '#F9FAFB',
  textSecondary: '#D1D5DB',
  textMuted: '#6B7280',
  border: '#1F2937',
  accent: '#F9FAFB',
  accentText: '#111827',
  danger: '#F87171',
  success: '#4ADE80',
  warning: '#FBBF24',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  full: 999,
} as const;

export interface TaskColorOption {
  key: string;
  label: string;
  hex: string;
}

export const TASK_COLORS: TaskColorOption[] = [
  { key: 'charcoal', label: 'Slate', hex: '#111827' },
  { key: 'indigo', label: 'Indigo', hex: '#4F46E5' },
  { key: 'ocean', label: 'Ocean', hex: '#0284C7' },
  { key: 'emerald', label: 'Emerald', hex: '#059669' },
  { key: 'amber', label: 'Amber', hex: '#D97706' },
  { key: 'coral', label: 'Coral', hex: '#E11D48' },
  { key: 'violet', label: 'Violet', hex: '#7C3AED' },
];
