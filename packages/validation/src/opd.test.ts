import { describe, expect, it } from 'vitest';
import { appointmentCreateSchema, buildSlots, canMarkNoShow, canMemberChange, canAppointmentTransition, checkInWindow, opdSessionCreateSchema, specialtyLabel } from './opd';

const at = (iso: string) => new Date(iso);

describe('OPD rules', () => {
  it('splits a session into slots and reserves the first ones for members', () => {
    const s = buildSlots(at('2026-12-11T04:00:00Z'), at('2026-12-11T05:00:00Z'), 15, 2);
    expect(s).toHaveLength(4);
    expect(s.map((x) => x.memberFree)).toEqual([true, true, false, false]);
    expect(s[3].endsAt.toISOString()).toBe('2026-12-11T05:00:00.000Z');
  });
  it('drops a trailing partial slot', () => {
    expect(buildSlots(at('2026-12-11T04:00:00Z'), at('2026-12-11T04:50:00Z'), 20)).toHaveLength(2);
  });
  it('allows member changes only up to 2 hours before', () => {
    const slot = at('2026-12-11T10:00:00Z');
    expect(canMemberChange(slot, at('2026-12-11T08:00:00Z'))).toBe(true);
    expect(canMemberChange(slot, at('2026-12-11T08:00:01Z'))).toBe(false);
  });
  it('opens check-in 60 minutes before and closes 30 minutes after', () => {
    const slot = at('2026-12-11T10:00:00Z');
    expect(checkInWindow(slot, at('2026-12-11T08:59:00Z'))).toBe('EARLY');
    expect(checkInWindow(slot, at('2026-12-11T09:00:00Z'))).toBe('OPEN');
    expect(checkInWindow(slot, at('2026-12-11T10:30:00Z'))).toBe('OPEN');
    expect(checkInWindow(slot, at('2026-12-11T10:31:00Z'))).toBe('CLOSED');
  });
  it('allows a no-show only 30 minutes after the slot start', () => {
    expect(canMarkNoShow(at('2026-12-11T10:00:00Z'), at('2026-12-11T10:29:00Z'))).toBe(false);
    expect(canMarkNoShow(at('2026-12-11T10:00:00Z'), at('2026-12-11T10:30:00Z'))).toBe(true);
  });
  it('enforces the appointment state machine', () => {
    expect(canAppointmentTransition('BOOKED', 'CHECKED_IN')).toBe(true);
    expect(canAppointmentTransition('BOOKED', 'COMPLETED')).toBe(false);
    expect(canAppointmentTransition('COMPLETED', 'CANCELLED')).toBe(false);
    expect(canAppointmentTransition('CHECKED_IN', 'CANCELLED')).toBe(false);
  });
  it('validates sessions', () => {
    const base = { departmentId: 'd', professionalId: 'p', slotMinutes: 15, feePaise: 50000, startsAt: '2026-12-11T04:00:00Z' };
    expect(opdSessionCreateSchema.safeParse({ ...base, endsAt: '2026-12-11T07:00:00Z' }).success).toBe(true);
    expect(opdSessionCreateSchema.safeParse({ ...base, endsAt: '2026-12-11T03:00:00Z' }).success).toBe(false);
    expect(opdSessionCreateSchema.safeParse({ ...base, endsAt: '2026-12-11T13:00:00Z' }).success).toBe(false);
  });
  it('requires a reason for the visit', () => {
    expect(appointmentCreateSchema.safeParse({ slotId: 's', patientName: 'A B', reason: '', idempotencyKey: 'abcdefgh' }).success).toBe(false);
  });
  it('labels specialties', () => {
    expect(specialtyLabel('ent')).toBe('ENT');
    expect(specialtyLabel('unknown')).toBe('unknown');
  });
});
