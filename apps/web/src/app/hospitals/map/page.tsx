'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LocateFixed, MapPin, Navigation, Phone } from 'lucide-react';
import { Badge, Button, Card, CardBody, EmptyState, ErrorState, LoadingBlock, Notice, PageHeader, Select } from '@hnw/ui';
import { api, qs } from '@/lib/api';
import type { HospitalHit } from '@/lib/opd';

// Schematic outline of India (lng, lat), simplified — for orientation only, not for navigation or boundaries.
const OUTLINE: Array<[number, number]> = [[68.2, 23.7], [70, 20.8], [72.8, 19], [73.5, 15.8], [74.8, 12.8], [76.3, 9.5], [77.5, 8.1], [78.2, 8.9], [79.9, 10.3], [80.3, 13.1], [80.1, 15.8], [82.3, 16.6], [84.8, 19.2], [87, 21.5], [88.9, 21.6], [89, 22.5], [88.2, 24.3], [89.8, 25.9], [92, 25.1], [92.6, 23], [93.4, 24], [94.6, 25.6], [95.4, 27.3], [97.2, 28.2], [95.9, 29], [94, 29], [92, 26.9], [89.8, 26.7], [88.1, 27.9], [86, 27.8], [84, 27.5], [81, 28.6], [80.1, 30.6], [79, 31.2], [78.7, 32.6], [79.5, 34.6], [77.8, 35.5], [75.9, 36.6], [74.3, 35], [73.8, 34.2], [74.6, 32.5], [75.3, 32.2], [74.4, 30.9], [73.4, 29.9], [72, 28], [70.6, 27.5], [69.5, 26.7], [70.2, 25.6], [68.8, 24.3]];
const W = 420, H = 470, LNG0 = 67, LNG1 = 98, LAT0 = 6, LAT1 = 37.5;
const px = (lng: number) => ((lng - LNG0) / (LNG1 - LNG0)) * W;
const py = (lat: number) => ((LAT1 - lat) / (LAT1 - LAT0)) * H;

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

export default function HospitalMap() {
  const [city, setCity] = useState('');
  const [sel, setSel] = useState<string | null>(null);
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const [geoErr, setGeoErr] = useState('');
  const q = useQuery({ queryKey: ['hospitals', 'map', city], queryFn: () => api<HospitalHit[]>(`/hospitals${qs({ city })}`) });
  const all = useQuery({ queryKey: ['hospitals', 'map', ''], queryFn: () => api<HospitalHit[]>('/hospitals') });
  const cities = useMemo(() => [...new Set((all.data ?? []).map((h) => h.city))].sort(), [all.data]);
  const list = useMemo(() => {
    const rows = (q.data ?? []).filter((h) => h.latitude != null && h.longitude != null).map((h) => ({ ...h, distance: me ? km(me, { lat: h.latitude!, lng: h.longitude! }) : null }));
    return me ? rows.sort((a, b) => a.distance! - b.distance!) : rows;
  }, [q.data, me]);
  const locate = () => {
    setGeoErr('');
    if (!navigator.geolocation) return setGeoErr('Your browser can’t share location.');
    navigator.geolocation.getCurrentPosition((p) => setMe({ lat: p.coords.latitude, lng: p.coords.longitude }), () => setGeoErr('Location wasn’t shared. You can still pick a city.'), { timeout: 10_000 });
  };
  const active = list.find((h) => h.id === sel);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <PageHeader eyebrow="Hospitals" title="Hospital map" description="HNW network hospitals by location. Use your location to sort by distance — it stays in your browser and isn’t sent to HNW." />
      <Notice tone="warning" className="mb-4">In an emergency call 112 or 108 and go to the nearest emergency department — don’t search here first.</Notice>
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <Select aria-label="City" value={city} onChange={(e) => { setCity(e.target.value); setSel(null); }} className="w-48"><option value="">All cities</option>{cities.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
        <Button variant="secondary" onClick={locate}><LocateFixed className="h-4 w-4" /> Near me</Button>
        <Link className="text-sm text-orange-600 underline" href="/hospitals">List view</Link>
      </div>
      {geoErr && <Notice tone="info" className="mb-4">{geoErr}</Notice>}
      {q.isLoading ? <LoadingBlock rows={6} /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !list.length ? <EmptyState icon={<MapPin className="h-8 w-8" />} title="No hospitals with a location here" description="Try another city or the list view." /> : (
        <div className="grid gap-6 lg:grid-cols-[440px_1fr]">
          <Card>
            <CardBody>
              <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Schematic map of HNW hospitals in India" className="h-auto w-full">
                <polygon points={OUTLINE.map(([lng, lat]) => `${px(lng)},${py(lat)}`).join(' ')} fill="#eef3f9" stroke="#c9d6e6" strokeWidth={1.5} />
                {me && <g><circle cx={px(me.lng)} cy={py(me.lat)} r={7} fill="#257de0" stroke="#fff" strokeWidth={2} /><title>You</title></g>}
                {list.map((h) => {
                  const on = h.id === sel;
                  return (
                    <g key={h.id} onClick={() => setSel(h.id)} className="cursor-pointer" tabIndex={0} role="button" aria-label={h.displayName} onKeyDown={(e) => e.key === 'Enter' && setSel(h.id)}>
                      <circle cx={px(h.longitude!)} cy={py(h.latitude!)} r={14} fill="transparent" />
                      <circle cx={px(h.longitude!)} cy={py(h.latitude!)} r={on ? 9 : 6} fill={on ? '#f07828' : '#102a46'} stroke="#fff" strokeWidth={2} />
                      <title>{h.displayName}, {h.city}</title>
                    </g>
                  );
                })}
              </svg>
              <p className="mt-2 text-xs text-slate-500">Schematic, not to scale and not an official boundary map. Use “Directions” for navigation.</p>
            </CardBody>
          </Card>
          <div className="space-y-3">
            {active && <p className="text-sm text-slate-600">Selected: <span className="font-medium text-navy">{active.displayName}</span></p>}
            <ul className="space-y-3">
              {list.map((h) => (
                <li key={h.id}>
                  <Card className={h.id === sel ? 'ring-2 ring-orange' : ''}>
                    <CardBody className="flex flex-wrap items-start justify-between gap-3">
                      <button className="text-left" onClick={() => setSel(h.id)}>
                        <p className="font-semibold text-navy">{h.displayName} {h.isDemo && <Badge tone="neutral">Sample</Badge>}</p>
                        <p className="text-sm text-slate-600">{h.addressLine}, {h.city}{h.distance != null ? ` · ${h.distance < 10 ? h.distance.toFixed(1) : Math.round(h.distance)} km away` : ''}</p>
                        <p className="text-xs text-slate-500">{h.departments.length} departments · {h.openSlots7d} OPD slots this week{h.memberBenefit ? ' · member benefit' : ''}</p>
                      </button>
                      <div className="flex flex-wrap gap-2 text-sm">
                        <Link className="rounded-full bg-navy px-3 py-1.5 font-medium text-white" href={`/hospitals/${h.id}`}>Book OPD</Link>
                        <a className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 font-medium text-navy ring-1 ring-navy-100" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${h.latitude},${h.longitude}`}><Navigation className="h-3.5 w-3.5" /> Directions</a>
                        <a className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 font-medium text-navy ring-1 ring-navy-100" href={`tel:${h.contactPhone}`}><Phone className="h-3.5 w-3.5" /> Call</a>
                      </div>
                    </CardBody>
                  </Card>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
