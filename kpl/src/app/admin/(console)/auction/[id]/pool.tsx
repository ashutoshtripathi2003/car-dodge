"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Layers, Plus, Shuffle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, STATUS_TONE } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { EmptyState, Panel } from "@/components/ui/misc";
import { cn } from "@/components/ui/cn";
import { formatMoney } from "@/lib/format";
import { label, LOT_STATUSES, PLAYING_ROLES, ROLE_SHORT, type PlayingRole } from "@/lib/labels";
import { addToPool, orderPoolByCategory, removeFromPool, reorderPool, searchPoolCandidates, shufflePool, updateLots } from "../actions";

export interface PoolLot {
  id: string; sequence: number; status: string; base_price: number; category_id: string | null; round: number; sold_price: number | null; sold_team: string | null;
  bid_count: number; player_id: string; registration_id: string; full_name: string; playing_role: string | null; city: string | null;
}
interface Category { id: string; name: string; color: string; base_price: number; sort_order: number }

export function PoolManager({ auctionId, lots, categories, symbol, defaultPrice, canEdit }: {
  auctionId: string; lots: PoolLot[]; categories: Category[]; symbol: string; defaultPrice: number; canEdit: boolean;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [cat, setCat] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<"remove" | "shuffle" | "group" | null>(null);
  const [busy, start] = useTransition();
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const shown = lots.filter((l) => (!status || l.status === status) && (!cat || (cat === "none" ? !l.category_id : l.category_id === cat))
    && (!q || `${l.full_name} ${l.registration_id} ${l.city ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const editable = (l: PoolLot) => l.status === "queued" || l.status === "unsold";
  const filtered = Boolean(q || status || cat);
  const run = (fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, after?: () => void) => start(async () => {
    const r = await fn();
    if (r.ok) { toast.success(r.message); after?.(); router.refresh(); } else toast.error(r.error);
  });

  const move = (lot: PoolLot, dir: -1 | 1) => {
    const ids = lots.map((l) => l.id);
    const i = ids.indexOf(lot.id), j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    run(() => reorderPool(auctionId, ids));
  };
  const groupByCategory = () => run(() => orderPoolByCategory(auctionId), () => setConfirm(null));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const selectable = shown.filter(editable);
  const allSel = selectable.length > 0 && selectable.every((l) => sel.has(l.id));
  const selected = lots.filter((l) => sel.has(l.id));
  const counts = Object.fromEntries(LOT_STATUSES.map((s) => [s, lots.filter((l) => l.status === s).length]));

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Search" htmlFor="pool-q" className="w-60"><Input id="pool-q" type="search" placeholder="Name, ID or city" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
        <Field label="Status" htmlFor="pool-status" className="w-40">
          <Select id="pool-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All ({lots.length})</option>
            {LOT_STATUSES.map((s) => <option key={s} value={s}>{label(s)} ({counts[s]})</option>)}
          </Select>
        </Field>
        <Field label="Category" htmlFor="pool-cat" className="w-44">
          <Select id="pool-cat" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="">All</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="none">No category</option>
          </Select>
        </Field>
        {canEdit && (
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" onClick={() => setConfirm("group")} disabled={!categories.length || lots.length < 2}><Layers className="size-4" aria-hidden /> Order by category</Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirm("shuffle")} disabled={counts.queued < 2}><Shuffle className="size-4" aria-hidden /> Shuffle</Button>
            <Button size="sm" onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden /> Add players</Button>
          </div>
        )}
      </div>

      {canEdit && sel.size > 0 && (
        <div className="sticky top-2 z-10 mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-gold/40 bg-night px-4 py-2.5 shadow-xl" role="region" aria-label="Selected players">
          <span className="text-sm font-medium">{sel.size} selected</span>
          <Button size="sm" variant="subtle" onClick={() => setEditing(true)}>Change category or base price</Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirm("remove")} disabled={!selected.some((l) => l.status === "queued" && !l.bid_count)}><Trash2 className="size-4" aria-hidden /> Remove from pool</Button>
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSel(new Set())}>Clear selection</Button>
        </div>
      )}

      <Panel>
        {!lots.length ? (
          <EmptyState title="The pool is empty" action={canEdit && <Button onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden /> Add players</Button>}>
            Add approved, auction-eligible players, or import a spreadsheet of player names or registration IDs.
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-steel">
                <tr className="border-b border-line">
                  {canEdit && <th className="w-10 px-4 py-3"><input type="checkbox" aria-label="Select all shown" className="size-4 accent-gold" checked={allSel} onChange={() => setSel(allSel ? new Set() : new Set(selectable.map((l) => l.id)))} /></th>}
                  <th className="w-14 px-3 py-3 font-medium">Order</th>
                  <th className="px-3 py-3 font-medium">Player</th>
                  <th className="px-3 py-3 font-medium">Role</th>
                  <th className="px-3 py-3 font-medium">Category</th>
                  <th className="px-3 py-3 text-right font-medium">Base price</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  {canEdit && !filtered && <th className="w-24 px-3 py-3"><span className="sr-only">Move</span></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {shown.map((l) => {
                  const c = l.category_id ? catMap.get(l.category_id) : null;
                  const idx = lots.indexOf(l);
                  return (
                    <tr key={l.id} className={cn(sel.has(l.id) && "bg-gold/[0.05]")}>
                      {canEdit && <td className="px-4 py-2.5">{editable(l) && <input type="checkbox" aria-label={`Select ${l.full_name}`} className="size-4 accent-gold" checked={sel.has(l.id)} onChange={() => toggle(l.id)} />}</td>}
                      <td className="px-3 py-2.5 tabular text-steel">{l.sequence}</td>
                      <td className="px-3 py-2.5"><p className="font-medium">{l.full_name}</p><p className="text-xs text-steel">{l.registration_id}{l.city ? `, ${l.city}` : ""}</p></td>
                      <td className="px-3 py-2.5 text-mist">{ROLE_SHORT[l.playing_role as PlayingRole] ?? label(l.playing_role)}</td>
                      <td className="px-3 py-2.5">{c ? <span className="inline-flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: c.color }} aria-hidden />{c.name}</span> : <span className="text-steel">None</span>}</td>
                      <td className="px-3 py-2.5 text-right tabular">{formatMoney(l.base_price, symbol)}</td>
                      <td className="px-3 py-2.5">
                        <Badge tone={STATUS_TONE[l.status] ?? "neutral"}>{label(l.status)}</Badge>
                        {l.status === "sold" && <span className="ml-2 text-xs text-mist tabular">{l.sold_team} for {formatMoney(l.sold_price, symbol)}</span>}
                        {l.round > 1 && <span className="ml-2 text-xs text-steel">Round {l.round}</span>}
                      </td>
                      {canEdit && !filtered && (
                        <td className="px-3 py-2.5">
                          {l.status === "queued" && (
                            <div className="flex gap-1">
                              <Button size="sm" variant="ghost" aria-label={`Move ${l.full_name} up`} disabled={busy || idx === 0} onClick={() => move(l, -1)}><ArrowUp className="size-4" /></Button>
                              <Button size="sm" variant="ghost" aria-label={`Move ${l.full_name} down`} disabled={busy || idx === lots.length - 1} onClick={() => move(l, 1)}><ArrowDown className="size-4" /></Button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!shown.length && <p className="px-5 py-6 text-sm text-steel">No players match these filters.</p>}
          </div>
        )}
      </Panel>
      {canEdit && filtered && lots.length > 1 && <p className="mt-2 text-xs text-steel">Clear the filters to change the order.</p>}

      {adding && <AddPlayers auctionId={auctionId} categories={categories} symbol={symbol} defaultPrice={defaultPrice} onClose={() => setAdding(false)} />}
      {editing && <EditLots ids={[...sel]} categories={categories} onClose={() => setEditing(false)} onDone={() => { setEditing(false); setSel(new Set()); }} />}
      <ConfirmDialog open={confirm === "remove"} onClose={() => setConfirm(null)} tone="danger" busy={busy} confirmLabel="Remove from pool"
        title={`Remove ${selected.filter((l) => l.status === "queued" && !l.bid_count).length} players from the pool?`}
        description="They stay approved and can be added again later. Players already auctioned are skipped."
        onConfirm={() => run(() => removeFromPool(selected.filter((l) => l.status === "queued" && !l.bid_count).map((l) => l.id)), () => { setConfirm(null); setSel(new Set()); })} />
      <ShuffleDialog open={confirm === "shuffle"} categories={categories} busy={busy} onClose={() => setConfirm(null)}
        onConfirm={(c) => run(() => shufflePool(auctionId, c), () => setConfirm(null))} />
      <ConfirmDialog open={confirm === "group"} onClose={() => setConfirm(null)} busy={busy} confirmLabel="Order by category" title="Order the pool by category?"
        description="Players are grouped in category display order, keeping their current order within each category. Players without a category go last."
        onConfirm={groupByCategory} />
    </>
  );
}

function ShuffleDialog({ open, categories, busy, onClose, onConfirm }: { open: boolean; categories: Category[]; busy: boolean; onClose: () => void; onConfirm: (c: string | null) => void }) {
  const [c, setC] = useState("");
  return (
    <ConfirmDialog open={open} onClose={onClose} busy={busy} confirmLabel="Shuffle" title="Shuffle the queue?" onConfirm={() => onConfirm(c || null)}
      description="Queued players swap places at random. Players already auctioned are not affected.">
      {categories.length > 0 && (
        <Field label="Players to shuffle" htmlFor="sh-cat">
          <Select id="sh-cat" value={c} onChange={(e) => setC(e.target.value)}>
            <option value="">Every queued player</option>
            {categories.map((x) => <option key={x.id} value={x.id}>Only {x.name}</option>)}
          </Select>
        </Field>
      )}
    </ConfirmDialog>
  );
}

function EditLots({ ids, categories, onClose, onDone }: { ids: string[]; categories: Category[]; onClose: () => void; onDone: () => void }) {
  const router = useRouter();
  const [category, setCategory] = useState("keep");
  const [price, setPrice] = useState("");
  const [busy, start] = useTransition();
  return (
    <Dialog open onClose={onClose} title={`Change ${ids.length} player${ids.length === 1 ? "" : "s"}`} description="Only players who have not been sold or withdrawn are changed."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={() => start(async () => {
        const r = await updateLots({ lotIds: ids, categoryId: category === "keep" ? undefined : category === "none" ? null : category, basePrice: price === "" ? undefined : price });
        if (r.ok) { toast.success(r.message); onDone(); router.refresh(); } else toast.error(r.error);
      })}>Apply changes</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category" htmlFor="el-cat">
          <Select id="el-cat" value={category} onChange={(e) => { setCategory(e.target.value); const c = categories.find((x) => x.id === e.target.value); if (c && price === "") setPrice(String(c.base_price)); }}>
            <option value="keep">Keep current</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="none">No category</option>
          </Select>
        </Field>
        <Field label="Base price" htmlFor="el-price" hint="Leave empty to keep current"><Input id="el-price" type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}

interface Candidate { id: string; registration_id: string; full_name: string; playing_role: string | null; city: string | null; skill_level: string | null }

function AddPlayers({ auctionId, categories, symbol, defaultPrice, onClose }: { auctionId: string; categories: Category[]; symbol: string; defaultPrice: number; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [found, setFound] = useState<Candidate[] | null>(null);
  const [pick, setPick] = useState<Set<string>>(new Set());
  const [category, setCategory] = useState("");
  const [price, setPrice] = useState("");
  const [busy, start] = useTransition();
  const [searching, search] = useTransition();
  const find = (next: { q?: string; role?: string } = {}) => search(async () => {
    const r = await searchPoolCandidates(auctionId, { q: next.q ?? q, role: next.role ?? role });
    if (r.ok) setFound((r.data ?? []) as Candidate[]); else toast.error(r.error);
  });
  // Load the first page of candidates when the dialog opens.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { find(); }, []);
  const cat = categories.find((c) => c.id === category);
  const effective = price !== "" ? Number(price) : cat?.base_price ?? defaultPrice;
  const all = (found ?? []).length > 0 && (found ?? []).every((c) => pick.has(c.id));
  return (
    <Dialog open onClose={onClose} size="xl" title="Add players to the pool" description="Only approved, auction-eligible players who are not in a squad or already in this pool are listed."
      footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!pick.size} onClick={() => start(async () => {
        const r = await addToPool(auctionId, { playerIds: [...pick], categoryId: category, basePrice: price });
        if (r.ok) { toast.success(r.message); onClose(); router.refresh(); } else toast.error(r.error);
      })}>Add {pick.size || ""} to pool</Button></>}>
      <div className="space-y-4">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); find(); }}>
          <Field label="Search" htmlFor="ap-q" className="min-w-48 flex-1"><Input id="ap-q" type="search" value={q} placeholder="Name, ID or city" onChange={(e) => setQ(e.target.value)} /></Field>
          <Field label="Role" htmlFor="ap-role" className="w-40">
            <Select id="ap-role" value={role} onChange={(e) => { setRole(e.target.value); find({ role: e.target.value }); }}>
              <option value="">Any role</option>
              {PLAYING_ROLES.map((r) => <option key={r} value={r}>{label(r)}</option>)}
            </Select>
          </Field>
          <Button type="submit" variant="subtle" loading={searching}>Search</Button>
        </form>
        <div className="max-h-80 overflow-auto rounded-lg border border-line">
          {found?.length ? (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-night text-left text-xs text-steel">
                <tr><th className="w-10 px-3 py-2"><input type="checkbox" aria-label="Select all" className="size-4 accent-gold" checked={all} onChange={() => setPick(all ? new Set() : new Set(found.map((c) => c.id)))} /></th><th className="px-2 py-2 font-medium">Player</th><th className="px-2 py-2 font-medium">Role</th><th className="px-2 py-2 font-medium">Skill</th></tr>
              </thead>
              <tbody className="divide-y divide-line/60">
                {found.map((c) => (
                  <tr key={c.id} className="cursor-pointer hover:bg-white/[0.02]" onClick={() => setPick((s) => { const n = new Set(s); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })}>
                    <td className="px-3 py-2"><input type="checkbox" aria-label={`Select ${c.full_name}`} className="size-4 accent-gold" checked={pick.has(c.id)} readOnly /></td>
                    <td className="px-2 py-2"><span className="font-medium">{c.full_name}</span> <span className="text-xs text-steel">{c.registration_id}{c.city ? `, ${c.city}` : ""}</span></td>
                    <td className="px-2 py-2 text-mist">{label(c.playing_role)}</td>
                    <td className="px-2 py-2 text-mist">{c.skill_level ? label(c.skill_level) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="px-4 py-6 text-sm text-steel">{searching || found === null ? "Searching…" : "No players available. Approve players and mark them auction-eligible in the player database first."}</p>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="ap-cat">
            <Select id="ap-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">No category</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name} ({formatMoney(c.base_price, symbol)})</option>)}
            </Select>
          </Field>
          <Field label="Base price" htmlFor="ap-price" hint={`Leave empty to use ${formatMoney(effective, symbol)}`}><Input id="ap-price" type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
        </div>
      </div>
    </Dialog>
  );
}
