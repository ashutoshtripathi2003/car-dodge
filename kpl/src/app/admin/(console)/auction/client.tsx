"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { formatMoney, isoToIstLocal } from "@/lib/format";
import { deleteAuction, deleteAuctionCompletely, deleteCategory, saveAuction, saveCategory } from "./actions";

const FORMATS = [
  {
    value: "category_draw",
    title: "Category draw (KPL format)",
    text: "Put a category on the board and draw chits. Players with no bids go to the garage and come back later. Each team takes one player per category, and the last player goes to the last team at the average price.",
  },
  { value: "queue", title: "Queue", text: "Players come up one after another in pool order." },
] as const;

export function AuctionButton({ auction, hideDelete = false }: { auction?: { id: string; name: string; scheduled_at: string | null; status: string; format: string }; hideDelete?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({
    name: auction?.name ?? "KPL 2027 Player Auction",
    scheduled_at: isoToIstLocal(auction?.scheduled_at) || "",
    format: auction?.format ?? "category_draw",
  });
  const formatLocked = Boolean(auction && auction.status !== "scheduled");
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, start] = useTransition();
  return (
    <>
      <Button size={auction ? "sm" : "md"} variant={auction ? "ghost" : "gold"} onClick={() => setOpen(true)}>{auction ? "Edit details" : <><Plus className="size-4" aria-hidden /> New auction</>}</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={auction ? "Edit auction" : "New auction"}
        footer={<>
          {auction?.status === "scheduled" && !hideDelete && <Button variant="ghost" className="mr-auto text-danger" onClick={() => setConfirmDelete(true)}>Delete auction</Button>}
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button loading={busy} form="auction-form" type="submit">{auction ? "Save changes" : "Create auction"}</Button>
        </>}>
        <form id="auction-form" className="space-y-4" noValidate onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await saveAuction(auction?.id ?? null, v);
            if (!r.ok) { setErrors(r.fieldErrors ?? {}); toast.error(r.error); return; }
            toast.success(r.message); setOpen(false);
            if (!auction && r.data) router.push(`/admin/auction/${r.data.id}`); else router.refresh();
          });
        }}>
          <Field label="Name" htmlFor="auc-name" error={errors.name}><Input id="auc-name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
          <Field label="Date and time (IST)" htmlFor="auc-when" hint="Optional. Shown on the dashboard."><Input id="auc-when" type="datetime-local" value={v.scheduled_at} onChange={(e) => setV({ ...v, scheduled_at: e.target.value })} /></Field>
          <fieldset disabled={formatLocked}>
            <legend className="mb-2 text-sm font-medium text-mist">How players come up</legend>
            <div className="grid gap-2">
              {FORMATS.map((f) => (
                <label key={f.value} className="flex cursor-pointer gap-3 rounded-xl border border-line p-3 has-[:checked]:border-gold has-[:checked]:bg-gold/5 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-70">
                  <input type="radio" name="auc-format" value={f.value} checked={v.format === f.value} onChange={() => setV({ ...v, format: f.value })} className="mt-1 accent-[var(--color-gold)]" />
                  <span>
                    <span className="block font-semibold text-paper">{f.title}</span>
                    <span className="mt-0.5 block text-sm text-steel">{f.text}</span>
                  </span>
                </label>
              ))}
            </div>
            {formatLocked && <p className="mt-2 text-xs text-steel">The format can only be changed before the auction starts.</p>}
          </fieldset>
        </form>
      </Dialog>
      {auction && (
        <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} tone="danger" title="Delete this auction?" confirmLabel="Delete auction" busy={busy}
          description="Only possible before it starts and once the pool is empty."
          onConfirm={() => start(async () => { const r = await deleteAuction(auction.id); if (r.ok) { toast.success(r.message); router.push("/admin/auction"); } else { toast.error(r.error); setConfirmDelete(false); } })} />
      )}
    </>
  );
}

/** Super Admin: delete an auction at any stage except while it is live, undoing everything it did. */
export function DeleteAuctionButton({ auction, poolCount, soldCount }: { auction: { id: string; name: string; status: string }; poolCount: number; soldCount: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  const live = auction.status === "live";
  const parts = [
    poolCount ? `${poolCount} player${poolCount === 1 ? "" : "s"} leave the pool` : null,
    soldCount ? `${soldCount} bought player${soldCount === 1 ? "" : "s"} leave their team and are free again, and each team gets its money back` : null,
    auction.status !== "scheduled" ? "all bids and the auction log are removed" : null,
  ].filter(Boolean);
  return (
    <>
      <Button size="sm" variant="ghost" className="text-danger" disabled={live} title={live ? "Pause the auction before deleting it" : undefined} onClick={() => setOpen(true)}>
        <Trash2 className="size-4" aria-hidden /> Delete auction
      </Button>
      <ConfirmDialog open={open} onClose={() => setOpen(false)} tone="danger" busy={busy} confirmWord="DELETE" confirmLabel="Delete auction"
        title={`Delete "${auction.name}"?`}
        description={<>
          {parts.length ? <>Everything this auction did is undone: {parts.join("; ")}.</> : "This auction is empty and has not started."}
          {" "}Player registrations are kept. This cannot be undone.
        </>}
        onConfirm={() => start(async () => {
          const r = await deleteAuctionCompletely(auction.id, auction.name);
          if (r.ok) { toast.success(r.message); setOpen(false); router.push("/admin/auction"); router.refresh(); }
          else toast.error(r.error);
        })} />
    </>
  );
}

interface Category { id: string; name: string; description: string | null; base_price: number; max_per_team: number | null; color: string; sort_order: number }

export function CategoryManager({ categories, counts, symbol, defaultPrice, canEdit }: { categories: Category[]; counts: Record<string, number>; symbol: string; defaultPrice: number; canEdit: boolean }) {
  const [edit, setEdit] = useState<Category | "new" | null>(null);
  return (
    <>
      {categories.length ? (
        <ul className="divide-y divide-line/60">
          {categories.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-4 px-5 py-3 text-sm">
              <span className="size-3 rounded-full" style={{ background: c.color }} aria-hidden />
              <div className="min-w-40 flex-1"><p className="font-medium">{c.name}</p>{c.description && <p className="text-xs text-steel">{c.description}</p>}</div>
              <span className="text-mist">Base {formatMoney(c.base_price, symbol)}</span>
              <span className="w-36 text-mist">{c.max_per_team === null ? "One per team in a draw" : `Up to ${c.max_per_team} per team`}</span>
              <span className="w-24 text-steel">{counts[c.id] ?? 0} in pools</span>
              {canEdit && <Button size="sm" variant="ghost" onClick={() => setEdit(c)}>Edit</Button>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 py-4 text-sm text-steel">No categories. Players without one use the default base price of {formatMoney(defaultPrice, symbol)}.</p>
      )}
      {canEdit && <div className="border-t border-line px-5 py-3"><Button size="sm" variant="subtle" onClick={() => setEdit("new")}><Plus className="size-4" aria-hidden /> Add category</Button></div>}
      {edit && <CategoryDialog category={edit === "new" ? null : edit} next={categories.length} defaultPrice={defaultPrice} inUse={edit !== "new" && (counts[edit.id] ?? 0) > 0} onClose={() => setEdit(null)} />}
    </>
  );
}

function CategoryDialog({ category, next, defaultPrice, inUse, onClose }: { category: Category | null; next: number; defaultPrice: number; inUse: boolean; onClose: () => void }) {
  const router = useRouter();
  const [v, setV] = useState({
    name: category?.name ?? "", description: category?.description ?? "", base_price: String(category?.base_price ?? defaultPrice),
    max_per_team: category?.max_per_team?.toString() ?? "", color: category?.color ?? "#C4952C", sort_order: String(category?.sort_order ?? next),
  });
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [busy, start] = useTransition();
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  return (
    <Dialog open onClose={onClose} title={category ? `Edit ${category.name}` : "Add category"}
      footer={<>
        {category && <Button variant="ghost" className="mr-auto text-danger" onClick={() => start(async () => { const r = await deleteCategory(category.id); if (r.ok) { toast.success(r.message); onClose(); router.refresh(); } else toast.error(r.error); })}>Delete</Button>}
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button loading={busy} form="cat-form" type="submit">{category ? "Save category" : "Add category"}</Button>
      </>}>
      <form id="cat-form" className="grid gap-4 sm:grid-cols-2" noValidate onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveCategory(category?.id ?? null, v);
          if (r.ok) { toast.success(r.message); onClose(); router.refresh(); } else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); }
        });
      }}>
        <Field label="Name" htmlFor="cat-name" error={errors.name}><Input id="cat-name" value={v.name} onChange={set("name")} placeholder="Marquee" /></Field>
        <Field label="Colour" htmlFor="cat-color" error={errors.color}>
          <div className="flex gap-2"><input type="color" aria-label="Pick colour" className="h-11 w-12 rounded-lg border border-line bg-transparent" value={v.color} onChange={set("color")} /><Input id="cat-color" value={v.color} onChange={set("color")} /></div>
        </Field>
        <Field label="Description" htmlFor="cat-desc" className="sm:col-span-2"><Input id="cat-desc" value={v.description} onChange={set("description")} /></Field>
        <Field label="Base price" htmlFor="cat-price" error={errors.base_price} hint={inUse ? "Applies to players added from now on. Change existing ones from the pool." : undefined}><Input id="cat-price" type="number" min={0} value={v.base_price} onChange={set("base_price")} /></Field>
        <Field label="Maximum per team" htmlFor="cat-max" error={errors.max_per_team} hint="Leave empty for one player per team in a category draw auction (no limit in a queue auction)"><Input id="cat-max" type="number" min={0} value={v.max_per_team} onChange={set("max_per_team")} /></Field>
        <Field label="Display order" htmlFor="cat-order"><Input id="cat-order" type="number" min={0} value={v.sort_order} onChange={set("sort_order")} /></Field>
      </form>
    </Dialog>
  );
}
