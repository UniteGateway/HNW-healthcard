import Link from 'next/link';
export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="text-3xl font-semibold text-navy">Page not found</h1>
      <p className="mt-2 text-slate-600">The page you’re looking for doesn’t exist or you don’t have access to it.</p>
      <Link href="/" className="mt-6 inline-block rounded-full bg-navy px-4 py-2 text-sm font-medium text-white">Back home</Link>
    </div>
  );
}
