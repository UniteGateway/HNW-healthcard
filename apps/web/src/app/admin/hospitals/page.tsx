import { ProviderTable } from '@/components/provider-table';
export default function AdminHospitals() {
  return <ProviderTable type="hospitals" title="Hospitals" description="Licence status, recent OPD volume and ratings. Suspending hides a hospital from members straight away." />;
}
