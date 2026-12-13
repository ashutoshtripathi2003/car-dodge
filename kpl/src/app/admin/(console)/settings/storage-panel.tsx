"use client";

import { useState } from "react";
import { CheckCircle2, CircleAlert, CircleDashed, HardDrive } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { putToSignedUrl } from "@/lib/upload-client";
import { finishStorageTest, prepareStorageTest } from "./storage-actions";

type Summary = { enabled: true; privateBucket: string; publicBucket: string; publicUrl: string } | { enabled: false; missing: string[] };
type Step = { label: string; state: "waiting" | "ok" | "failed"; help?: string };

const STEPS = [
  "Upload a test file to the private bucket",
  "Upload a test file to the public bucket",
  "Open the public file from this browser",
  "Read both files back on the server",
];

/** Where files are stored, and a one-click check that Cloudflare R2 works from this browser. */
export function StoragePanel({ summary, origin }: { summary: Summary; origin: string }) {
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    const s: Step[] = STEPS.map((label) => ({ label, state: "waiting" }));
    const show = () => setSteps(s.map((x) => ({ ...x })));
    const fail = (i: number, help: string) => { s[i] = { ...s[i], state: "failed", help }; show(); };
    show();
    const content = `KPL storage check ${new Date().toISOString()}`;
    const file = new Blob([content], { type: "text/plain" });
    try {
      const prep = await prepareStorageTest(file.size);
      if (!prep.ok) return fail(0, prep.error);
      const t = prep.data!;
      const cors = (bucket: string) => `Check the CORS rule on the "${bucket}" bucket in Cloudflare allows ${origin} with GET and PUT, and that the R2 keys have read and write access to it.`;
      try { await putToSignedUrl(t.privateUrl, file); s[0].state = "ok"; show(); } catch { return fail(0, summary.enabled ? cors(summary.privateBucket) : ""); }
      try { await putToSignedUrl(t.publicUrl, file); s[1].state = "ok"; show(); } catch { return fail(1, summary.enabled ? cors(summary.publicBucket) : ""); }
      try {
        const res = await fetch(t.publicReadUrl, { cache: "no-store" });
        if (!res.ok || (await res.text()) !== content) throw new Error();
        s[2].state = "ok"; show();
      } catch {
        fail(2, `The public address ${summary.enabled ? summary.publicUrl : ""} did not return the file. Check that public access (the r2.dev address or your own domain) is turned on for the public bucket, that NEXT_PUBLIC_R2_PUBLIC_URL matches it, and that its CORS rule allows ${origin}.`);
      }
      const done = await finishStorageTest(t.key, content);
      if (!done.ok) return fail(3, done.error);
      if (done.data!.privateOk && done.data!.publicOk) { s[3].state = "ok"; show(); }
      else fail(3, "The server could not read the files back. Check the R2 keys have read access to both buckets.");
    } finally {
      setBusy(false);
    }
  }

  const allOk = steps?.every((x) => x.state === "ok");
  return (
    <div className="space-y-4 p-5">
      <div className="flex items-start gap-3">
        <HardDrive className="mt-0.5 size-5 shrink-0 text-gold" aria-hidden />
        {summary.enabled ? (
          <div className="text-sm">
            <p className="font-semibold text-paper">New uploads are saved in Cloudflare R2.</p>
            <p className="mt-1 text-steel">
              Private player files: bucket <span className="text-mist">{summary.privateBucket}</span>. Website media: bucket <span className="text-mist">{summary.publicBucket}</span>, served from <span className="break-all text-mist">{summary.publicUrl}</span>.
              Files uploaded before the switch stay in Supabase and keep working.
            </p>
          </div>
        ) : (
          <div className="text-sm">
            <p className="font-semibold text-paper">Files are saved in Supabase Storage.</p>
            <p className="mt-1 text-steel">
              To use Cloudflare R2 instead, add these settings in Netlify, then publish the site again: {summary.missing.join(", ")}. The steps are in the deployment guide.
            </p>
          </div>
        )}
      </div>
      {summary.enabled && (
        <div className="space-y-3">
          <Button variant="outline" size="sm" loading={busy} onClick={run}>Test file storage</Button>
          {steps && (
            <ol className="space-y-2 text-sm" aria-live="polite">
              {steps.map((x) => (
                <li key={x.label} className="flex gap-2">
                  {x.state === "ok" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                    : x.state === "failed" ? <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
                    : <CircleDashed className="mt-0.5 size-4 shrink-0 text-steel" aria-hidden />}
                  <span>
                    <span className={cn(x.state === "failed" ? "text-danger" : x.state === "ok" ? "text-paper" : "text-steel")}>{x.label}{x.state === "ok" ? ": working" : x.state === "failed" ? ": failed" : ""}</span>
                    {x.help && <span className="block text-steel">{x.help}</span>}
                  </span>
                </li>
              ))}
            </ol>
          )}
          {allOk && <p className="text-sm text-success" role="status">Cloudflare R2 is working. New photos, documents and website media are saved there.</p>}
        </div>
      )}
    </div>
  );
}
