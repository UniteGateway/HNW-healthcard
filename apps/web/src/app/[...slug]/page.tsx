import { PlannedScreen } from '@/components/planned-screen';

export default async function PlannedRoute({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  return <PlannedScreen route={'/' + slug.join('/')} />;
}
