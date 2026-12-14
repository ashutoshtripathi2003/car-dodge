"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Panel, RichText } from "@/components/ui/misc";
import { cn } from "@/components/ui/cn";
import { formatDateTime } from "@/lib/format";
import { savePage } from "../content-actions";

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
