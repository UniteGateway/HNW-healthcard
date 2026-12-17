'use client';
import { CommPage } from '@/components/community-ui';
import { EventList } from '@/components/events-ui';

export default function Events() {
  return <CommPage title="Events" description="Walks, webinars and health camps organised by HNW and partners."><EventList /></CommPage>;
}
