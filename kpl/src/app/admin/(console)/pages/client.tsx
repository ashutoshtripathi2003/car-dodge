"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/field";
import { Panel, PanelHeader, RichText } from "@/components/ui/misc";
import { ConfirmDialog } from "@/components/ui/confirm";
import { cn } from "@/components/ui/cn";
import { formatDateTime } from "@/lib/format";
import { deleteFaq, saveFaq, savePage } from "../content-actions";

interface Page { key: string; title: string; subtitle: string | null; body: string; updated_at: string; path: string }

export function PagesEditor({ pages }: { pages: Page[] }) {
  const router = useRouter();
  const [key, setKey] = useState(pages[0]?.key);
  const page = pages.find((p) => p.key === key);
  const [draft, setDraft] = useState<Record<string, Page>>({});
  const [preview, setPreview] = useState(false);
  const [busy, start] = useTransition();
  if (!page) return null;
  const v = draft[page.key] ?? page;
  const set = (patch: Partial<Page>) => setDraft((d) => ({ ...d, [page.key]: { ...v, ...patch } }));
  const dirty = Boolean(draft[page.key]);
  return (
    <Panel className="grid md:grid-cols-[220px_1fr]">
      <nav className="border-b border-line p-3 md:border-b-0 md:border-r" aria-label="Pages">
        <ul className="space-y-0.5">
          {pages.map((p) => (
            <li key={p.key}>
              <button onClick={() => setKey(p.key)} aria-current={p.key === key ? "page" : undefined}
                className={cn("w-full rounded-lg px-3 py-2 text-left text-sm", p.key === key ? "bg-gold/12 font-semibold text-gold-light" : "text-mist hover:bg-white/5")}>
                {p.title}{draft[p.key] && <span className="ml-1 text-ember" aria-label="unsaved changes">•</span>}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <form className="space-y-4 p-5" onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await savePage(page.key, { title: v.title, subtitle: v.subtitle || null, body: v.body });
          if (r.ok) { toast.success(r.message); setDraft((d) => { const n = { ...d }; delete n[page.key]; return n; }); router.refresh(); } else toast.error(r.error);
        });
      }}>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-steel">
          <span>Last saved {formatDateTime(page.updated_at)}</span>
          <Link href={page.path} target="_blank" className="inline-flex items-center gap-1 hover:text-paper">View on website <ExternalLink className="size-3" aria-hidden /></Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title" htmlFor="pg-title"><Input id="pg-title" value={v.title} onChange={(e) => set({ title: e.target.value })} /></Field>
          <Field label="Subtitle" htmlFor="pg-subtitle"><Input id="pg-subtitle" value={v.subtitle ?? ""} onChange={(e) => set({ subtitle: e.target.value })} /></Field>
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="pg-body" className="text-sm font-medium text-mist">Content</label>
            <Button type="button" size="sm" variant="ghost" onClick={() => setPreview((p) => !p)}>{preview ? "Edit" : "Preview"}</Button>
          </div>
          {preview ? <div className="min-h-80 rounded-lg border border-line bg-ink/40 p-5"><RichText text={v.body} /></div>
            : <Textarea id="pg-body" rows={18} value={v.body} onChange={(e) => set({ body: e.target.value })} />}
          <p className="mt-1.5 text-xs text-steel">Blank line between paragraphs. “## ” for headings, “- ” for bullets, **bold**, [link text](https://…).</p>
        </div>
        <div className="flex justify-end gap-2">
          {dirty && <Button type="button" variant="ghost" onClick={() => setDraft((d) => { const n = { ...d }; delete n[page.key]; return n; })}>Discard changes</Button>}
          <Button type="submit" loading={busy} disabled={!dirty}>Save page</Button>
        </div>
      </form>
    </Panel>
  );
}

interface Faq { id: string; question: string; answer: string; sort_order: number; is_published: boolean }

export function FaqEditor({ faqs }: { faqs: Faq[] }) {
  const [editing, setEditing] = useState<Faq | "new" | null>(null);
  return (
    <Panel className="mt-6">
      <PanelHeader title="Frequently asked questions" actions={<Button size="sm" onClick={() => setEditing("new")}>Add question</Button>} />
      {editing === "new" && <FaqForm onDone={() => setEditing(null)} />}
      <ul className="divide-y divide-line">
        {faqs.map((f) => (
          <li key={f.id} className="px-5 py-3">
            {editing !== "new" && editing?.id === f.id ? <FaqForm faq={f} onDone={() => setEditing(null)} /> : (
              <div className="flex items-start gap-4">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{f.question} {!f.is_published && <span className="text-xs text-steel">(hidden)</span>}</p>
                  <p className="mt-1 line-clamp-2 text-sm text-steel">{f.answer}</p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setEditing(f)}>Edit</Button>
              </div>
            )}
          </li>
        ))}
        {!faqs.length && editing !== "new" && <li className="px-5 py-4 text-sm text-steel">No questions yet.</li>}
      </ul>
    </Panel>
  );
}

function FaqForm({ faq, onDone }: { faq?: Faq; onDone: () => void }) {
  const router = useRouter();
  const [v, setV] = useState({ question: faq?.question ?? "", answer: faq?.answer ?? "", sort_order: String(faq?.sort_order ?? 0), is_published: faq?.is_published ?? true });
  const [busy, start] = useTransition();
  const [del, setDel] = useState(false);
  const id = faq?.id ?? "new";
  return (
    <form className="space-y-3 bg-white/[0.02] p-4" onSubmit={(e) => {
      e.preventDefault();
      start(async () => { const r = await saveFaq(faq?.id ?? null, v); if (r.ok) { toast.success(r.message); onDone(); router.refresh(); } else toast.error(r.error); });
    }}>
      <Field label="Question" htmlFor={`fq-q-${id}`}><Input id={`fq-q-${id}`} value={v.question} onChange={(e) => setV((s) => ({ ...s, question: e.target.value }))} /></Field>
      <Field label="Answer" htmlFor={`fq-a-${id}`}><Textarea id={`fq-a-${id}`} rows={4} value={v.answer} onChange={(e) => setV((s) => ({ ...s, answer: e.target.value }))} /></Field>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Order" htmlFor={`fq-o-${id}`} className="w-24"><Input id={`fq-o-${id}`} type="number" value={v.sort_order} onChange={(e) => setV((s) => ({ ...s, sort_order: e.target.value }))} /></Field>
        <Checkbox id={`fq-p-${id}`} checked={v.is_published} onChange={(e) => setV((s) => ({ ...s, is_published: e.target.checked }))} label="Show on the website" />
        <div className="ml-auto flex gap-2">
          {faq && <Button type="button" variant="ghost" onClick={() => setDel(true)}>Delete</Button>}
          <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
          <Button type="submit" loading={busy}>Save</Button>
        </div>
      </div>
      <ConfirmDialog open={del} onClose={() => setDel(false)} title="Delete this question?" confirmLabel="Delete" tone="danger"
        onConfirm={() => start(async () => { const r = await deleteFaq(faq!.id); if (r.ok) { onDone(); router.refresh(); } else toast.error(r.error); })} />
    </form>
  );
}
