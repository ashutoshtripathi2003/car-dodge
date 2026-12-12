"use client";

import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";

/** Signs the administrator out after a period without keyboard, mouse or touch activity. */
export function IdleTimeout({ minutes }: { minutes: number }) {
  const last = useRef(0);
  const [warn, setWarn] = useState(false);
  useEffect(() => {
    if (!minutes) return;
    last.current = Date.now();
    const bump = () => {
      last.current = Date.now();
      setWarn(false);
    };
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const id = setInterval(() => {
      const idle = (Date.now() - last.current) / 60000;
      if (idle >= minutes) signOut("idle");
      else setWarn(idle >= minutes - 1);
    }, 10000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, bump));
      clearInterval(id);
    };
  }, [minutes]);
  if (!warn) return null;
  return (
    <div role="alertdialog" aria-live="assertive" className="fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border border-gold/40 bg-night p-4 shadow-2xl">
      <p className="text-sm font-semibold">You’ll be signed out in under a minute</p>
      <p className="mt-1 text-sm text-steel">For security, inactive sessions end automatically.</p>
      <Button size="sm" className="mt-3" onClick={() => { setWarn(false); }}>Stay signed in</Button>
    </div>
  );
}
