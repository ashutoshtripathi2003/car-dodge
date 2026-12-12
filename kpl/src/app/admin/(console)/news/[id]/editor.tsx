"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { ConfirmDialog } from "@/components/ui/confirm";
import { RichText } from "@/components/ui/misc";
import { MediaUpload } from "@/components/admin/media-upload";
import { ANNOUNCEMENT_CATEGORIES, label } from "@/lib/labels";
import { slugify } from "@/lib/format";
import { deleteAnnouncement, saveAnnouncement } from "../../content-actions";

type V = { title: string; slug: string; category: string; excerpt: string; body: string; cover_path: string | null; is_pinned: boolean; is_published: boolean };

export function NewsEditor({ id, initial }: { id: string | null; initial: V }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [preview, setPreview] = useState(false);
  const [del, setDel] = useState(false);
  const [busy, start] = useTransition();
  const [slugTouched, setSlugTouched] = useState(Boolean(id));

  const save = (publish?: boolean) =>
    start(async () => {
      const payload = { ...v, is_published: publish ?? v.is_published };
      const r = await saveAnnouncement(id, payload);
      if (!r.ok) { setErrors(r.fieldErrors ?? {}); return void toast.error(r.error); }
      setErrors({});
      setV(payload);
      toast.success(r.message);
      if (!id && r.data && typeof r.data === "object" && "id" in r.data) router.replace(`/admin/news/${(r.data as { id: string }).id}`);
      else router.refresh();
    });

  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-5" noValidate>
      <div className="grid gap-4 sm:grid-cols-[1fr_240px]">
        <Field label="Title" htmlFor="n-title" required error={errors.title}>
          <Input id="n-title" value={v.title} onChange={(e) => setV((s) => ({ ...s, title: e.target.value, ...(slugTouched ? {} : { slug: slugify(e.target.value) }) }))} />
        </Field>
        <Field label="Category" htmlFor="n-category">
          <Select id="n-category" value={v.category} onChange={(e) => setV((s) => ({ ...s, category: e.target.value }))}>
            {ANNOUNCEMENT_CATEGORIES.map((c) => <option key={c} value={c}>{label(c)}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Web address" htmlFor="n-slug" required error={errors.slug} hint={`/news/${v.slug || "your-title"}`}>
        <Input id="n-slug" value={v.slug} onChange={(e) => { setSlugTouched(true); setV((s) => ({ ...s, slug: e.target.value })); }} />
      </Field>
      <Field label="Summary" htmlFor="n-excerpt" error={errors.excerpt} hint="One or two sentences shown in lists and link previews">
        <Textarea id="n-excerpt" rows={2} className="min-h-16" value={v.excerpt} onChange={(e) => setV((s) => ({ ...s, excerpt: e.target.value }))} maxLength={400} />
      </Field>
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor="n-body" className="text-sm font-medium text-mist">Body</label>
          <div className="flex gap-1 rounded-lg bg-white/5 p-0.5 text-xs" role="tablist">
            <button type="button" role="tab" aria-selected={!preview} onClick={() => setPreview(false)} className={`rounded-md px-3 py-1 ${!preview ? "bg-night-3 text-paper" : "text-steel"}`}>Write</button>
            <button type="button" role="tab" aria-selected={preview} onClick={() => setPreview(true)} className={`rounded-md px-3 py-1 ${preview ? "bg-night-3 text-paper" : "text-steel"}`}>Preview</button>
          </div>
        </div>
        {preview ? (
          <div className="min-h-64 rounded-lg border border-line bg-ink/40 p-5"><RichText text={v.body || "Nothing to preview yet."} /></div>
        ) : (
          <Textarea id="n-body" rows={14} value={v.body} onChange={(e) => setV((s) => ({ ...s, body: e.target.value }))} className="font-[family-name:var(--font-barlow)]" />
        )}
        <p className="mt-1.5 text-xs text-steel">Separate paragraphs with a blank line. Start a line with “## ” for a heading or “- ” for a bullet. **Bold** and [links](https://…) work too.</p>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium text-mist">Cover image</p>
        <MediaUpload folder="news" aspect="wide" value={v.cover_path} onChange={(p) => setV((s) => ({ ...s, cover_path: p }))} />
      </div>
      <Checkbox id="n-pinned" checked={v.is_pinned} onChange={(e) => setV((s) => ({ ...s, is_pinned: e.target.checked }))} label="Pin to the top of the news list" />
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
        <div>{id && <Button type="button" variant="ghost" onClick={() => setDel(true)}>Delete</Button>}</div>
        <div className="flex gap-2">
          {v.is_published ? (
            <>
              <Button type="button" variant="outline" loading={busy} onClick={() => save(false)}>Unpublish</Button>
              <Button type="submit" loading={busy}>Save changes</Button>
            </>
          ) : (
            <>
              <Button type="submit" variant="outline" loading={busy}>Save draft</Button>
              <Button type="button" loading={busy} onClick={() => save(true)}>Publish</Button>
            </>
          )}
        </div>
      </div>
      <ConfirmDialog open={del} onClose={() => setDel(false)} title="Delete this update?" description="It will be removed from the website immediately." confirmLabel="Delete update" tone="danger"
        onConfirm={() => start(async () => { const r = await deleteAnnouncement(id!); if (r.ok) { toast.success(r.message); router.push("/admin/news"); } else toast.error(r.error); })} />
    </form>
  );
}
