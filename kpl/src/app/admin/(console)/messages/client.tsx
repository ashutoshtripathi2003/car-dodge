"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, buttonClass } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm";
import { cn } from "@/components/ui/cn";
import { formatDateTime } from "@/lib/format";
import { deleteMessage, setMessageRead } from "../content-actions";

interface Msg { id: string; name: string; email: string; phone: string | null; subject: string; message: string; is_read: boolean; created_at: string }

export function MessageList({ messages }: { messages: Msg[] }) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [del, setDel] = useState<Msg | null>(null);
  const [, start] = useTransition();
  return (
    <ul className="divide-y divide-line">
      {messages.map((m) => (
        <li key={m.id}>
          <button className={cn("flex w-full flex-wrap items-baseline gap-3 px-5 py-3 text-left hover:bg-white/[0.02]", !m.is_read && "bg-gold/[0.04]")} aria-expanded={open === m.id}
            onClick={() => {
              setOpen(open === m.id ? null : m.id);
              if (!m.is_read) start(async () => { await setMessageRead(m.id, true); router.refresh(); });
            }}>
            {!m.is_read && <span className="size-2 rounded-full bg-gold" aria-label="Unread" />}
            <span className={cn("w-44 truncate", !m.is_read && "font-semibold")}>{m.name}</span>
            <span className="min-w-0 flex-1 truncate text-mist">{m.subject}</span>
            <time className="text-xs text-steel">{formatDateTime(m.created_at)}</time>
          </button>
          {open === m.id && (
            <div className="space-y-3 border-t border-line/60 bg-ink/30 px-5 py-4 text-sm">
              <p className="text-steel">{m.email}{m.phone ? `, ${m.phone}` : ""}</p>
              <p className="whitespace-pre-line">{m.message}</p>
              <div className="flex gap-2">
                <a className={buttonClass("gold", "sm")} href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.subject}`)}`}>Reply by email</a>
                <Button size="sm" variant="ghost" onClick={() => start(async () => { await setMessageRead(m.id, false); router.refresh(); })}>Mark unread</Button>
                <Button size="sm" variant="ghost" onClick={() => setDel(m)}>Delete</Button>
              </div>
            </div>
          )}
        </li>
      ))}
      <ConfirmDialog open={Boolean(del)} onClose={() => setDel(null)} title="Delete this message?" confirmLabel="Delete message" tone="danger"
        onConfirm={() => start(async () => { const r = await deleteMessage(del!.id); if (r.ok) { setDel(null); router.refresh(); } else toast.error(r.error); })} />
    </ul>
  );
}
