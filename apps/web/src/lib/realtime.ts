'use client';
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';

let socket: Socket | null = null;
export function getSocket() {
  if (typeof window === 'undefined') return null;
  if (!socket) {
    const url = process.env.NEXT_PUBLIC_WS_URL ?? `${window.location.protocol}//${window.location.hostname}:4000`;
    socket = io(url, { path: '/api/ws', withCredentials: true, transports: ['websocket'], reconnectionDelayMax: 10_000 });
  }
  return socket;
}

/**
 * Subscribes to real-time events and invalidates the affected queries. Events carry ids only;
 * data is always refetched through the authorised REST API.
 */
export function useRealtime(opts: { resourceId?: string } = {}) {
  const qc = useQueryClient();
  useEffect(() => {
    const s = getSocket();
    if (!s) return;
    if (opts.resourceId) s.emit('watch-resource', opts.resourceId);
    const onAvail = (p: { resourceId: string }) => {
      qc.invalidateQueries({ queryKey: ['resource', p.resourceId] });
      qc.invalidateQueries({ queryKey: ['calendar', p.resourceId] });
      qc.invalidateQueries({ queryKey: ['listing'] });
    };
    const onBooking = (p: { bookingId: string }) => {
      qc.invalidateQueries({ queryKey: ['booking', p.bookingId] });
      qc.invalidateQueries({ queryKey: ['bookings'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['me'] });
    };
    s.on('availability.changed', onAvail);
    s.on('census.updated', onAvail);
    s.on('booking.updated', onBooking);
    const onTele = () => qc.invalidateQueries({ queryKey: ['tele'] });
    s.on('tele.updated', onTele);
    const onSupport = () => qc.invalidateQueries({ queryKey: ['support'] });
    s.on('support.updated', onSupport);
    return () => {
      s.off('tele.updated', onTele);
      s.off('support.updated', onSupport);
      s.off('availability.changed', onAvail);
      s.off('census.updated', onAvail);
      s.off('booking.updated', onBooking);
    };
  }, [opts.resourceId, qc]);
}
