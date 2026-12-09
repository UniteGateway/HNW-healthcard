import Link from 'next/link';
import type { ComponentProps } from 'react';
import { buttonClass } from '@hnw/ui';

/** A link styled as a button (valid HTML: no <button> inside <a>). */
export function LinkButton({ variant, size, className, ...rest }: ComponentProps<typeof Link> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent'; size?: 'sm' | 'md' | 'lg' }) {
  return <Link className={buttonClass({ variant, size, className })} {...rest} />;
}
