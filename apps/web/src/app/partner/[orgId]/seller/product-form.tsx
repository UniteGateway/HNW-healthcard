'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Plus, Trash2 } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Field, Input, Notice, Select, Textarea } from '@hnw/ui';
import { GST_RATES_BPS, MART_CATEGORIES, MART_RETURN_DAYS, MART_STORE_LABEL, claimIssues, martCategory, prohibitedProduct } from '@hnw/validation';
import { ApiError, api } from '@/lib/api';
import { ProductImage } from '@/components/mart-ui';
import type { SellerProduct } from './shared';
import { sellerKey } from './shared';

const toRupees = (p?: number | null) => (p == null ? '' : String(p / 100));
const toPaise = (r: string) => Math.round(Number(r || 0) * 100);

export function ProductForm({ orgId, product, canEdit }: { orgId: string; product?: SellerProduct; canEdit: boolean }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [f, setF] = useState({
    name: product?.name ?? '', brand: product?.brand ?? '', category: product?.category ?? '', description: product?.description ?? '', unit: product?.unit ?? '',
    mrp: toRupees(product?.mrpPaise), price: toRupees(product?.pricePaise), gstRateBps: String(product?.gstRateBps ?? ''), hsnCode: product?.hsnCode ?? '',
    returnDays: String(product?.returnDays ?? ''), subscribePct: product ? String(product.subscribeBps / 100) : '0', stock: String(product?.stock ?? 0),
    shelfLifeMonths: product?.shelfLifeMonths ? String(product.shelfLifeMonths) : '', active: product?.active ?? true, imageFileId: product?.imageFileId ?? '',
  });
  const [highlights, setHighlights] = useState<string[]>(product?.highlights ?? ['']);
  const [attrs, setAttrs] = useState<Array<{ key: string; value: string }>>(product?.attributes?.length ? product.attributes : [{ key: '', value: '' }]);
  const [uploadErr, setUploadErr] = useState('');
  const set = (k: keyof typeof f, v: string | boolean) => setF((s) => ({ ...s, [k]: v }));
  const cat = martCategory(f.category);
  const onCategory = (c: string) => { const m = martCategory(c); setF((s) => ({ ...s, category: c, gstRateBps: m ? String(m.gstRateBps) : s.gstRateBps, returnDays: m ? String(m.returnDays) : s.returnDays })); };
  const hl = highlights.map((h) => h.trim()).filter(Boolean);
  const claims = claimIssues(f.name, f.description, ...hl);
  const banned = prohibitedProduct(f.name, f.description);
  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (!['image/png', 'image/jpeg'].includes(file.type)) throw new Error('Use a PNG or JPEG photo');
      if (file.size > 2_000_000) throw new Error('Photo must be under 2 MB');
      const base64 = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.onerror = () => rej(new Error('Could not read the file')); r.readAsDataURL(file); });
      return api<{ fileId: string }>(`/orgs/${orgId}/mart/images`, { body: { name: file.name, mime: file.type, base64 } });
    },
    onSuccess: (r) => { set('imageFileId', r.fileId); setUploadErr(''); },
    onError: (e) => setUploadErr((e as Error).message),
  });
  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: f.name, brand: f.brand, category: f.category, description: f.description, highlights: hl, attributes: attrs.filter((a) => a.key.trim() && a.value.trim()),
        unit: f.unit, mrpPaise: toPaise(f.mrp), pricePaise: toPaise(f.price), gstRateBps: Number(f.gstRateBps), hsnCode: f.hsnCode, returnDays: Number(f.returnDays),
        subscribeBps: Math.round(Number(f.subscribePct || 0) * 100), stock: Number(f.stock), shelfLifeMonths: f.shelfLifeMonths ? Number(f.shelfLifeMonths) : undefined, imageFileId: f.imageFileId || null, active: f.active,
      };
      return product ? api<SellerProduct>(`/orgs/${orgId}/mart/products/${product.id}`, { method: 'PUT', body }) : api<SellerProduct>(`/orgs/${orgId}/mart/products`, { body });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: sellerKey(orgId) }); router.push(`/partner/${orgId}/seller/catalogue`); },
  });
  const err = save.error as ApiError | null;
  const off = f.mrp && f.price ? Math.round((1 - Number(f.price) / Number(f.mrp)) * 100) : 0;
  return (
    <form className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="space-y-6">
        {product?.takenDownAt && <Notice tone="danger" title="Taken down by HNW">{product.takedownReason ?? 'This product breaks a listing rule.'} You can edit it, but it can’t go live again until HNW reviews it.</Notice>}
        <Card><CardHeader title="Basics" /><CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label="Product name" htmlFor="name" required className="sm:col-span-2"><Input id="name" value={f.name} onChange={(e) => set('name', e.target.value)} maxLength={120} /></Field>
          <Field label="Brand" htmlFor="brand" required><Input id="brand" value={f.brand} onChange={(e) => set('brand', e.target.value)} maxLength={60} /></Field>
          <Field label="Category" htmlFor="cat" required hint={cat ? `${MART_STORE_LABEL[cat.store]}${cat.food ? ' · food: FSSAI licence needed' : ''}` : undefined}><Select id="cat" value={f.category} onChange={(e) => onCategory(e.target.value)}><option value="">Choose</option>{MART_CATEGORIES.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}</Select></Field>
          <Field label="Pack / unit" htmlFor="unit" required hint="e.g. 500 g, 1 L, pack of 2"><Input id="unit" value={f.unit} onChange={(e) => set('unit', e.target.value)} maxLength={40} /></Field>
          {cat?.food && <Field label="Shelf life (months)" htmlFor="shelf" required><Input id="shelf" type="number" min={1} max={60} value={f.shelfLifeMonths} onChange={(e) => set('shelfLifeMonths', e.target.value)} /></Field>}
          <Field label="Description" htmlFor="desc" required className="sm:col-span-2" hint="Describe ingredients, size and how to use it. No health claims such as “cures”, “treats” or “lose 5 kg”."><Textarea id="desc" rows={5} value={f.description} onChange={(e) => set('description', e.target.value)} maxLength={2000} /></Field>
          {(claims.length > 0 || banned) && <div className="sm:col-span-2"><Notice tone="danger">{banned ? 'Medicines, tobacco, alcohol and similar products can’t be listed on HNWmart.' : `Remove these claims before saving: ${claims.join(', ')}.`}</Notice></div>}
        </CardBody></Card>
        <Card><CardHeader title="Highlights & details" description="Short bullet points and key facts shown on the product page." /><CardBody className="space-y-4">
          {highlights.map((h, i) => <div key={i} className="flex gap-2"><label className="sr-only" htmlFor={`hl-${i}`}>Highlight {i + 1}</label><Input id={`hl-${i}`} value={h} placeholder="e.g. Stone-ground, no added sugar" onChange={(e) => setHighlights((s) => s.map((x, n) => (n === i ? e.target.value : x)))} maxLength={120} /><Button type="button" variant="ghost" aria-label="Remove highlight" onClick={() => setHighlights((s) => s.filter((_, n) => n !== i))}><Trash2 className="h-4 w-4" /></Button></div>)}
          {highlights.length < 6 && <Button type="button" size="sm" variant="secondary" onClick={() => setHighlights((s) => [...s, ''])}><Plus className="h-4 w-4" /> Highlight</Button>}
          <div className="space-y-2 pt-2">{attrs.map((a, i) => <div key={i} className="grid grid-cols-[1fr_1.5fr_auto] gap-2"><Input aria-label={`Detail ${i + 1} name`} placeholder="e.g. Origin" value={a.key} onChange={(e) => setAttrs((s) => s.map((x, n) => (n === i ? { ...x, key: e.target.value } : x)))} maxLength={40} /><Input aria-label={`Detail ${i + 1} value`} placeholder="e.g. Nashik, Maharashtra" value={a.value} onChange={(e) => setAttrs((s) => s.map((x, n) => (n === i ? { ...x, value: e.target.value } : x)))} maxLength={120} /><Button type="button" variant="ghost" aria-label="Remove detail" onClick={() => setAttrs((s) => s.filter((_, n) => n !== i))}><Trash2 className="h-4 w-4" /></Button></div>)}</div>
          {attrs.length < 10 && <Button type="button" size="sm" variant="secondary" onClick={() => setAttrs((s) => [...s, { key: '', value: '' }])}><Plus className="h-4 w-4" /> Detail</Button>}
        </CardBody></Card>
        <Card><CardHeader title="Price, tax & returns" /><CardBody className="grid gap-4 sm:grid-cols-3">
          <Field label="MRP (₹)" htmlFor="mrp" required><Input id="mrp" type="number" min={1} step="0.01" value={f.mrp} onChange={(e) => set('mrp', e.target.value)} /></Field>
          <Field label="Selling price (₹)" htmlFor="price" required hint={off > 0 ? `${off}% below MRP` : 'Incl. GST, not above MRP'}><Input id="price" type="number" min={1} step="0.01" value={f.price} onChange={(e) => set('price', e.target.value)} /></Field>
          <Field label="Opening stock" htmlFor="stock" required hint={product ? 'Change stock from Inventory' : undefined}><Input id="stock" type="number" min={0} value={f.stock} disabled={!!product} onChange={(e) => set('stock', e.target.value)} /></Field>
          <Field label="GST rate" htmlFor="gst" required><Select id="gst" value={f.gstRateBps} onChange={(e) => set('gstRateBps', e.target.value)}><option value="">Choose</option>{GST_RATES_BPS.map((g) => <option key={g} value={g}>{g / 100}%</option>)}</Select></Field>
          <Field label="HSN code" htmlFor="hsn" required><Input id="hsn" inputMode="numeric" value={f.hsnCode} onChange={(e) => set('hsnCode', e.target.value)} maxLength={8} /></Field>
          <Field label="Return window" htmlFor="ret" required><Select id="ret" value={f.returnDays} onChange={(e) => set('returnDays', e.target.value)}><option value="">Choose</option>{MART_RETURN_DAYS.filter((d) => !cat?.food || d === 0).map((d) => <option key={d} value={d}>{d ? `${d} days` : 'Only if damaged, wrong or expired'}</option>)}</Select></Field>
          <Field label="Subscribe & save discount (%)" htmlFor="sub" hint="0 to switch off; up to 15%"><Input id="sub" type="number" min={0} max={15} step="0.5" value={f.subscribePct} onChange={(e) => set('subscribePct', e.target.value)} /></Field>
        </CardBody></Card>
      </div>
      <div className="space-y-4">
        <Card><CardHeader title="Photo" description="PNG or JPEG, under 2 MB. Show the actual product." /><CardBody className="space-y-3">
          <ProductImage p={{ id: product?.id ?? 'new', imageFileId: f.imageFileId || null, store: cat?.store ?? 'EVERYDAY', brand: f.brand || 'Brand', name: f.name || 'Product', category: f.category }} big />
          {f.imageFileId && !product?.imageFileId && <p className="text-xs text-emerald-700">Photo uploaded. Save to publish it.</p>}
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-navy-50 px-4 py-2 text-sm font-medium text-navy hover:bg-navy-100"><ImagePlus className="h-4 w-4" /> {upload.isPending ? 'Uploading…' : 'Upload photo'}<input type="file" accept="image/png,image/jpeg" className="sr-only" disabled={!canEdit} onChange={(e) => { const file = e.target.files?.[0]; if (file) upload.mutate(file); }} /></label>
          {uploadErr && <p role="alert" className="text-sm text-rose-700">{uploadErr}</p>}
        </CardBody></Card>
        <Card><CardBody className="space-y-3">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => set('active', e.target.checked)} /> Show on HNWmart</label>
          {err && <p role="alert" className="text-sm text-rose-700">{err.message}{err.body?.code === 'FSSAI_REQUIRED' && <> <Link href={`/partner/${orgId}/verification`} className="underline">Add FSSAI licence</Link></>}</p>}
          <Button type="submit" variant="accent" className="w-full" disabled={!canEdit || save.isPending || claims.length > 0 || banned}>{save.isPending ? 'Saving…' : product ? 'Save changes' : 'Add product'}</Button>
          {!canEdit && <p className="text-xs text-slate-500">You have view-only access.</p>}
          <p className="text-xs text-slate-500">Products must follow HNW’s listing rules and FSSAI labelling law. HNW may take down a product that breaks them.</p>
        </CardBody></Card>
      </div>
    </form>
  );
}
