"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PlayCircle, Trash2, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/field";
import { Dialog } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm";
import { MediaUpload, uploadPublicMedia } from "@/components/admin/media-upload";
import { publicStorageUrl } from "@/lib/env";
import { slugify } from "@/lib/format";
import { addGalleryItems, deleteAlbum, deleteGalleryItem, saveAlbum, updateGalleryItem } from "../../content-actions";

interface Album { id: string; title: string; slug: string; category: string; description: string | null; cover_path: string | null; event_date: string | null; is_published: boolean; sort_order: number }
interface Item { id: string; kind: string; file_path: string | null; video_url: string | null; caption: string | null }

export function NewAlbumButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Matches");
  const [busy, start] = useTransition();
  return (
    <>
      <Button onClick={() => setOpen(true)}>New album</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="New album">
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await saveAlbum(null, { title, slug: slugify(title), category, description: "", event_date: "", is_published: false, sort_order: 0 });
            if (r.ok && r.data && typeof r.data === "object") router.push(`/admin/gallery/${(r.data as { id: string }).id}`); else if (!r.ok) toast.error(r.error);
          });
        }}>
          <Field label="Title" htmlFor="al-new-title"><Input id="al-new-title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus /></Field>
          <Field label="Category" htmlFor="al-new-cat" hint="For example Matches, Auction, Opening ceremony"><Input id="al-new-cat" value={category} onChange={(e) => setCategory(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" loading={busy} disabled={title.trim().length < 2}>Create album</Button></div>
        </form>
      </Dialog>
    </>
  );
}

export function AlbumForm({ album }: { album: Album }) {
  const router = useRouter();
  const [v, setV] = useState({ ...album, description: album.description ?? "", event_date: album.event_date ?? "", sort_order: String(album.sort_order) });
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [busy, start] = useTransition();
  const [del, setDel] = useState(false);
  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      start(async () => { const r = await saveAlbum(album.id, v); if (r.ok) { toast.success(r.message); router.refresh(); } else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); } });
    }}>
      <Field label="Title" htmlFor="al-title" error={errors.title}><Input id="al-title" value={v.title} onChange={(e) => setV((s) => ({ ...s, title: e.target.value }))} /></Field>
      <Field label="Web address" htmlFor="al-slug" error={errors.slug} hint={`/gallery/${v.slug}`}><Input id="al-slug" value={v.slug} onChange={(e) => setV((s) => ({ ...s, slug: e.target.value }))} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Category" htmlFor="al-cat" error={errors.category}><Input id="al-cat" value={v.category} onChange={(e) => setV((s) => ({ ...s, category: e.target.value }))} /></Field>
        <Field label="Event date" htmlFor="al-date"><Input id="al-date" type="date" value={v.event_date} onChange={(e) => setV((s) => ({ ...s, event_date: e.target.value }))} /></Field>
      </div>
      <Field label="Description" htmlFor="al-desc"><Textarea id="al-desc" rows={3} value={v.description} onChange={(e) => setV((s) => ({ ...s, description: e.target.value }))} /></Field>
      <div><p className="mb-2 text-sm font-medium text-mist">Cover image</p><MediaUpload folder="gallery" aspect="wide" value={v.cover_path} onChange={(p) => setV((s) => ({ ...s, cover_path: p }))} /></div>
      <Checkbox id="al-pub" checked={v.is_published} onChange={(e) => setV((s) => ({ ...s, is_published: e.target.checked }))} label="Published on the website" />
      <div className="flex justify-between border-t border-line pt-4">
        <Button type="button" variant="ghost" onClick={() => setDel(true)}>Delete album</Button>
        <Button type="submit" loading={busy}>Save album</Button>
      </div>
      <ConfirmDialog open={del} onClose={() => setDel(false)} title="Delete this album and everything in it?" confirmLabel="Delete album" tone="danger"
        onConfirm={() => start(async () => { const r = await deleteAlbum(album.id); if (r.ok) { toast.success(r.message); router.push("/admin/gallery"); } else toast.error(r.error); })} />
    </form>
  );
}

export function AlbumItems({ albumId, items }: { albumId: string; items: Item[] }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [video, setVideo] = useState("");
  const [busy, start] = useTransition();

  async function uploadMany(files: FileList | null) {
    if (!files?.length) return;
    const paths: string[] = [];
    let i = 0;
    for (const f of Array.from(files).slice(0, 30)) {
      setProgress(`Uploading ${++i} of ${Math.min(files.length, 30)}`);
      try { paths.push(await uploadPublicMedia("gallery", f)); } catch (e) { toast.error(`${f.name}: ${(e as Error).message}`); }
    }
    setProgress(null);
    if (input.current) input.current.value = "";
    if (!paths.length) return;
    const r = await addGalleryItems(albumId, paths.map((p) => ({ kind: "image" as const, file_path: p })));
    if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error);
  }

  return (
    <div>
      <div className="flex flex-wrap items-end gap-3 border-b border-line p-5">
        <Button loading={Boolean(progress)} onClick={() => input.current?.click()}><UploadCloud className="size-4" aria-hidden /> {progress ?? "Upload photos"}</Button>
        <input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" tabIndex={-1} onChange={(e) => uploadMany(e.target.files)} />
        <form className="flex flex-1 items-end gap-2" onSubmit={(e) => {
          e.preventDefault();
          start(async () => { const r = await addGalleryItems(albumId, [{ kind: "video", video_url: video }]); if (r.ok) { setVideo(""); toast.success(r.message); router.refresh(); } else toast.error(r.error); });
        }}>
          <Field label="Add a YouTube or video link" htmlFor="gi-video" className="flex-1"><Input id="gi-video" type="url" placeholder="https://www.youtube.com/watch?v=…" value={video} onChange={(e) => setVideo(e.target.value)} /></Field>
          <Button type="submit" variant="outline" loading={busy} disabled={!video}>Add video</Button>
        </form>
      </div>
      {items.length ? (
        <ul className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((it) => <ItemCard key={it.id} item={it} />)}
        </ul>
      ) : <p className="p-5 text-sm text-steel">This album is empty.</p>}
    </div>
  );
}

function ItemCard({ item }: { item: Item }) {
  const router = useRouter();
  const [caption, setCaption] = useState(item.caption ?? "");
  const [busy, start] = useTransition();
  const url = publicStorageUrl(item.file_path);
  return (
    <li className="overflow-hidden rounded-xl border border-line">
      <div className="grid aspect-video place-items-center bg-night-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={url} alt={caption} className="size-full object-cover" /> : <a href={item.video_url!} target="_blank" rel="noreferrer" className="flex flex-col items-center gap-1 text-sm text-mist"><PlayCircle className="size-8 text-gold" aria-hidden />Video link</a>}
      </div>
      <div className="flex gap-2 p-2">
        <label htmlFor={`cap-${item.id}`} className="sr-only">Caption</label>
        <Input id={`cap-${item.id}`} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Caption" className="h-9 text-sm"
          onBlur={() => caption !== (item.caption ?? "") && start(async () => { const r = await updateGalleryItem(item.id, caption); if (!r.ok) toast.error(r.error); })} />
        <Button size="sm" variant="ghost" aria-label="Remove" loading={busy} onClick={() => start(async () => { const r = await deleteGalleryItem(item.id); if (r.ok) router.refresh(); else toast.error(r.error); })}>
          <Trash2 className="size-4" />
        </Button>
      </div>
    </li>
  );
}
