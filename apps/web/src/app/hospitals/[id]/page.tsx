import { buildScreenInventory } from '@hnw/validation';
import { PlannedScreen } from '@/components/planned-screen';
import { HospitalProfileView } from './profile-view';

/** /hospitals/<id or slug>. Unbuilt Module 05 screens (map, billing, …) show their roadmap page. */
export default async function HospitalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (buildScreenInventory().some((s) => s.route === `/hospitals/${id}`)) return <PlannedScreen route={`/hospitals/${id}`} />;
  return <HospitalProfileView id={id} />;
}
