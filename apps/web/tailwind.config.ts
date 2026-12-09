import type { Config } from 'tailwindcss';
import { colors, shadow, font } from '@hnw/design-tokens';

export default {
  content: ['./src/**/*.{ts,tsx}', '../../packages/ui/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: colors.navy,
        orange: colors.orange,
        gold: colors.gold,
        soft: colors.soft,
        ink: colors.ink,
        success: colors.success,
        warning: colors.warning,
        danger: colors.danger,
      },
      boxShadow: { card: shadow.card, lift: shadow.lift },
      fontFamily: { sans: [...font.sans] },
      keyframes: {
        'fade-up': { '0%': { opacity: '0', transform: 'translateY(16px)' }, '100%': { opacity: '1', transform: 'none' } },
        float: { '0%,100%': { transform: 'translateY(0) rotate(-3deg)' }, '50%': { transform: 'translateY(-10px) rotate(-3deg)' } },
      },
      animation: { 'fade-up': 'fade-up .7s ease-out both', float: 'float 6s ease-in-out infinite' },
    },
  },
  plugins: [],
} satisfies Config;
