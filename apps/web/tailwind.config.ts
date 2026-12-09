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
    },
  },
  plugins: [],
} satisfies Config;
