"use client";

import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Search, X } from "lucide-react";
import { Input, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { label, PAYMENT_STATUSES, PLAYING_ROLES, REGISTRATION_STATUSES, TSHIRT_SIZES } from "@/lib/labels";

type F = Record<string, string | number | undefined>;

const AUCTION = [
  ["eligible", "Eligible, not in pool"], ["not_in_pool", "Not eligible"], ["queued", "In pool, waiting"],
  ["sold", "Sold"], ["unsold", "Unsold"], ["withdrawn", "Withdrawn"],
] as const;

export function PlayerFiltersBar({ filters }: { filters: F }) {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(String(filters.q ?? ""));

  const apply = (patch: F) => {
    const next = { ...filters, ...patch, page: undefined };
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v !== undefined && v !== "" && !(k === "sort" && v === "newest")) sp.set(k, String(v));
    start(() => router.replace(`${path}${sp.size ? `?${sp}` : ""}`));
  };

  // Debounced search.
  useEffect(() => {
    if (q === String(filters.q ?? "")) return;
    const t = setTimeout(() => apply({ q: q || undefined }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const active = ["q", "status", "payment", "size", "role", "auction", "archived", "source"].some((k) => filters[k]);
  return (
    <div className="flex flex-wrap items-end gap-2" aria-busy={pending}>
      <div className="relative min-w-64 flex-1">
        <label htmlFor="pf-q" className="sr-only">Search players</label>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-steel" aria-hidden />
        <Input id="pf-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, ID, flat, jersey name or UPI reference" className="pl-9" />
      </div>
      <FilterSelect id="pf-status" label="Status" value={filters.status} onChange={(v) => apply({ status: v })}
        options={REGISTRATION_STATUSES.map((s) => [s, label(s)])} />
      <FilterSelect id="pf-payment" label="Payment" value={filters.payment} onChange={(v) => apply({ payment: v })}
        options={PAYMENT_STATUSES.map((s) => [s, label(s)])} />
      <FilterSelect id="pf-size" label="T-shirt size" value={filters.size} onChange={(v) => apply({ size: v })}
        options={TSHIRT_SIZES.map((s) => [s, s])} />
      <FilterSelect id="pf-role" label="Role" value={filters.role} onChange={(v) => apply({ role: v })}
        options={PLAYING_ROLES.map((s) => [s, label(s)])} />
      <FilterSelect id="pf-auction" label="Auction" value={filters.auction} onChange={(v) => apply({ auction: v })} options={AUCTION} />
      <FilterSelect id="pf-source" label="Source" value={filters.source} onChange={(v) => apply({ source: v })}
        options={[["web", "Online"], ["admin", "Added by admin"], ["import", "Imported"]]} />
      <FilterSelect id="pf-archived" label="Records" value={filters.archived} onChange={(v) => apply({ archived: v })}
        options={[["1", "Archived only"], ["all", "Active and archived"]]} placeholder="Active only" />
      <FilterSelect id="pf-sort" label="Sort" value={filters.sort === "newest" ? undefined : filters.sort} onChange={(v) => apply({ sort: v })}
        options={[["oldest", "Oldest first"], ["name", "Name"], ["id", "Registration ID"], ["flat", "Flat number"]]} placeholder="Newest first" />
      {active && (
        <Button variant="ghost" onClick={() => { setQ(""); start(() => router.replace(path)); }}>
          <X className="size-4" aria-hidden /> Clear
        </Button>
      )}
    </div>
  );
}

function FilterSelect({ id, label: l, value, onChange, options, placeholder = "All" }: {
  id: string; label: string; value: string | number | undefined; onChange: (v: string | undefined) => void;
  options: readonly (readonly [string, string])[]; placeholder?: string;
}) {
  return (
    <div className="w-40">
      <label htmlFor={id} className="mb-1 block text-xs text-steel">{l}</label>
      <Select id={id} value={String(value ?? "")} onChange={(e) => onChange(e.target.value || undefined)} className="h-10 text-sm">
        <option value="">{placeholder}</option>
        {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </Select>
    </div>
  );
}
