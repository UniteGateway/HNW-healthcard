'use client';
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DEFAULT_ACCESSIBILITY, type AccessibilityPrefs } from '@hnw/validation';
import { api } from '@/lib/api';
import { useMe } from '@/lib/session';

export const A11Y_KEY = 'hnw-a11y';

export function applyA11y(a: AccessibilityPrefs) {
  const el = document.documentElement;
  el.dataset.text = a.textSize;
  el.dataset.contrast = a.highContrast ? 'high' : 'normal';
  el.dataset.motion = a.reduceMotion ? 'reduce' : 'normal';
  el.dataset.links = a.underlineLinks ? 'underline' : 'normal';
  try { window.localStorage.setItem(A11Y_KEY, JSON.stringify(a)); } catch { /* storage unavailable */ }
}

/** Applies the member's saved display settings on every page; guests keep the ones stored on this device. */
export function A11yProvider() {
  const me = useMe();
  const q = useQuery({ queryKey: ['preferences'], queryFn: () => api<{ accessibility: AccessibilityPrefs }>('/me/preferences'), enabled: !!me.data });
  useEffect(() => {
    if (q.data) applyA11y({ ...DEFAULT_ACCESSIBILITY, ...q.data.accessibility });
  }, [q.data]);
  return null;
}

/** Runs before first paint so saved settings don't flash. */
export const A11Y_BOOT = `try{var a=JSON.parse(localStorage.getItem('${A11Y_KEY}')||'null');if(a){var e=document.documentElement;e.dataset.text=a.textSize;e.dataset.contrast=a.highContrast?'high':'normal';e.dataset.motion=a.reduceMotion?'reduce':'normal';e.dataset.links=a.underlineLinks?'underline':'normal';}}catch(_){}`;
