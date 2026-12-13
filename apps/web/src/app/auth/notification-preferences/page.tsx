'use client';
import { OnboardingPage } from '@/components/onboarding';
import { NotificationMatrix } from '@/components/notification-matrix';

export default function NotificationPreferencesPage() {
  return <OnboardingPage step={3} title="Notifications" description="Choose what we tell you about and how. Health reminders never include your results.">{() => <NotificationMatrix />}</OnboardingPage>;
}
