/** HNW brand tokens. Consumed by Tailwind config (web) and, later, Flutter theme generation. */
export const colors = {
  navy: { DEFAULT: '#102A46', 50: '#EEF3F8', 100: '#D6E1EC', 200: '#A9BED3', 300: '#7B9AB9', 400: '#4D769F', 500: '#2A5481', 600: '#1C3F64', 700: '#102A46', 800: '#0B1F35', 900: '#071424' },
  orange: { DEFAULT: '#F07828', 50: '#FEF3EB', 100: '#FDE2CF', 200: '#FAC49F', 300: '#F6A56F', 400: '#F3873F', 500: '#F07828', 600: '#C95E16', 700: '#9A4811' },
  gold: { DEFAULT: '#D5B06B', 50: '#FBF7EE', 100: '#F4EAD3', 300: '#E3C995', 500: '#D5B06B', 700: '#A3823F' },
  soft: '#F6F8FB',
  ink: '#1D1D1D',
  success: '#1E8E5A',
  warning: '#B7791F',
  danger: '#C0392B',
  info: '#2A5481',
} as const;

export const radius = { sm: '8px', md: '12px', lg: '18px', xl: '24px', pill: '999px' } as const;
export const font = {
  sans: ['Plus Jakarta Sans Variable', 'Inter', '-apple-system', 'BlinkMacSystemFont', 'SF Pro Text', 'Segoe UI', 'Roboto', 'sans-serif'],
} as const;
export const shadow = {
  card: '0 1px 2px rgba(16,42,70,0.04), 0 8px 24px rgba(16,42,70,0.06)',
  lift: '0 2px 4px rgba(16,42,70,0.06), 0 16px 40px rgba(16,42,70,0.10)',
} as const;
