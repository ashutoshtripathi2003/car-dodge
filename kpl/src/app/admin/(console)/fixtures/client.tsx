"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Dialog } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Panel, PanelHeader, EmptyState } from "@/components/ui/misc";
import { FIXTURE_STATUSES, RESULT_TYPES, label } from "@/lib/labels";
import { formatDateTime, isoToIstLocal } from "@/lib/format";
import { deleteFixture, deleteResult, saveFixture, saveResult } from "../content-actions";

interface Team { id: string; name: string; short_name: string }
interface Result {
  result_type: string; winner_team_id: string | null; team_a_runs: number | null; team_a_wickets: number | null; team_a_overs: number | null;
  team_b_runs: number | null; team_b_wickets: number | null; team_b_overs: number | null; summary: string | null; player_of_match_name: string | null;
  highlights: string | null; highlights_url: string | null;
}
interface Fixture {
  id: string; match_number: number; stage: string; team_a_id: string | null; team_b_id: string | null; team_a_label: string | null; team_b_label: string | null;
  starts_at: string; venue: string; status: string; notes: string | null; result: Result | null;
}

export function FixturesManager({ fixtures, teams, defaultVenue, overs }: { fixtures: Fixture[]; teams: Team[]; defaultVenue: string; overs: number }) {
  const [edit, setEdit] = useState<Fixture | "new" | null>(null);
  const [result, setResult] = useState<Fixture | null>(null);
  const name = (id: string | null, lbl: string | null) => teams.find((t) => t.id === id)?.short_name ?? lbl ?? "TBD";
  const nextNumber = Math.max(0, ...fixtures.map((f) => f.match_number)) + 1;
  return (
    <Panel>
      <PanelHeader title={`${fixtures.length} match${fixtures.length === 1 ? "" : "es"}`} actions={<Button size="sm" onClick={() => setEdit("new")} disabled={teams.length < 2} title={teams.length < 2 ? "Create at least two teams first" : undefined}>Add fixture</Button>} />
      {fixtures.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-b border-line text-left text-xs text-steel">
              <tr><th className="px-5 py-3 font-medium">Match</th><th className="px-3 py-3 font-medium">Teams</th><th className="px-3 py-3 font-medium">Starts</th><th className="px-3 py-3 font-medium">Status</th><th className="px-3 py-3 font-medium">Result</th><th className="px-5 py-3" /></tr>
            </thead>
            <tbody className="divide-y divide-line/70">
              {fixtures.map((f) => {
                const r = f.result;
                return (
                  <tr key={f.id}>
                    <td className="px-5 py-3"><span className="font-semibold tabular">#{f.match_number}</span> <span className="text-steel">{f.stage}</span></td>
                    <td className="px-3 py-3 font-medium">{name(f.team_a_id, f.team_a_label)} v {name(f.team_b_id, f.team_b_label)}</td>
                    <td className="px-3 py-3 text-mist">{formatDateTime(f.starts_at)}<span className="block text-xs text-steel">{f.venue}</span></td>
                    <td className="px-3 py-3"><Badge tone={f.status === "completed" ? "success" : f.status === "live" ? "ember" : f.status === "abandoned" ? "danger" : "neutral"}>{label(f.status)}</Badge></td>
                    <td className="px-3 py-3 text-mist">
                      {r ? (r.result_type === "normal" ? `${name(r.winner_team_id, null)} won` : label(r.result_type)) : "Not recorded"}
                      {r && r.team_a_runs !== null && <span className="block text-xs text-steel tabular">{r.team_a_runs}/{r.team_a_wickets} ({r.team_a_overs}) v {r.team_b_runs}/{r.team_b_wickets} ({r.team_b_overs})</span>}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Button size="sm" variant="ghost" onClick={() => setEdit(f)}>Edit</Button>
                      <Button size="sm" variant={r ? "ghost" : "subtle"} onClick={() => setResult(f)} disabled={!f.team_a_id || !f.team_b_id} title={!f.team_a_id || !f.team_b_id ? "Assign both teams first" : undefined}>{r ? "Edit result" : "Record result"}</Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <EmptyState title="No fixtures yet">{teams.length < 2 ? "Create the teams first, then schedule matches." : "Add the first match of the season."}</EmptyState>}
      {edit && <FixtureDialog fixture={edit === "new" ? null : edit} teams={teams} defaultVenue={defaultVenue} nextNumber={nextNumber} onClose={() => setEdit(null)} />}
      {result && <ResultDialog fixture={result} teams={teams} overs={overs} onClose={() => setResult(null)} />}
    </Panel>
  );
}

function FixtureDialog({ fixture, teams, defaultVenue, nextNumber, onClose }: { fixture: Fixture | null; teams: Team[]; defaultVenue: string; nextNumber: number; onClose: () => void }) {
  const router = useRouter();
  const [v, setV] = useState({
    match_number: String(fixture?.match_number ?? nextNumber), stage: fixture?.stage ?? "League", team_a_id: fixture?.team_a_id ?? "", team_b_id: fixture?.team_b_id ?? "",
    team_a_label: fixture?.team_a_label ?? "", team_b_label: fixture?.team_b_label ?? "", starts_at: isoToIstLocal(fixture?.starts_at) || "",
    venue: fixture?.venue ?? defaultVenue, status: fixture?.status ?? "scheduled", notes: fixture?.notes ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [busy, start] = useTransition();
  const [del, setDel] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  return (
    <Dialog open onClose={onClose} title={fixture ? `Edit match #${fixture.match_number}` : "Add fixture"} size="lg">
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => {
        e.preventDefault();
        start(async () => { const r = await saveFixture(fixture?.id ?? null, v); if (r.ok) { toast.success(r.message); onClose(); router.refresh(); } else { setErrors(r.fieldErrors ?? {}); toast.error(r.error); } });
      }}>
        <Field label="Match number" htmlFor="fx-num" error={errors.match_number}><Input id="fx-num" type="number" min={1} value={v.match_number} onChange={set("match_number")} /></Field>
        <Field label="Stage" htmlFor="fx-stage" hint="League, Qualifier 1, Final…"><Input id="fx-stage" value={v.stage} onChange={set("stage")} /></Field>
        {(["a", "b"] as const).map((s) => (
          <div key={s} className="space-y-2">
            <Field label={`Team ${s.toUpperCase()}`} htmlFor={`fx-${s}`} error={errors[`team_${s}_id`]}>
              <Select id={`fx-${s}`} value={v[`team_${s}_id`]} onChange={set(`team_${s}_id`)}>
                <option value="">To be decided</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            </Field>
            {!v[`team_${s}_id`] && <Input aria-label={`Team ${s.toUpperCase()} placeholder`} placeholder="Placeholder, e.g. Winner Q1" value={v[`team_${s}_label`]} onChange={set(`team_${s}_label`)} />}
          </div>
        ))}
        <Field label="Date and time (IST)" htmlFor="fx-start" error={errors.starts_at}><Input id="fx-start" type="datetime-local" value={v.starts_at} onChange={set("starts_at")} /></Field>
        <Field label="Venue" htmlFor="fx-venue" error={errors.venue}><Input id="fx-venue" value={v.venue} onChange={set("venue")} /></Field>
        <Field label="Status" htmlFor="fx-status"><Select id="fx-status" value={v.status} onChange={set("status")}>{FIXTURE_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select></Field>
        <Field label="Notes" htmlFor="fx-notes" className="sm:col-span-2"><Textarea id="fx-notes" rows={2} className="min-h-16" value={v.notes} onChange={set("notes")} /></Field>
        <div className="flex justify-between border-t border-line pt-4 sm:col-span-2">
          <div>{fixture && <Button type="button" variant="ghost" onClick={() => setDel(true)}>Delete fixture</Button>}</div>
          <div className="flex gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Save fixture</Button></div>
        </div>
      </form>
      <ConfirmDialog open={del} onClose={() => setDel(false)} title="Delete this fixture and its result?" confirmLabel="Delete fixture" tone="danger"
        onConfirm={() => start(async () => { const r = await deleteFixture(fixture!.id); if (r.ok) { toast.success(r.message); onClose(); router.refresh(); } else toast.error(r.error); })} />
    </Dialog>
  );
}

function ResultDialog({ fixture, teams, overs, onClose }: { fixture: Fixture; teams: Team[]; overs: number; onClose: () => void }) {
  const router = useRouter();
  const r = fixture.result;
  const s = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));
  const [v, setV] = useState({
    result_type: r?.result_type ?? "normal", winner_team_id: r?.winner_team_id ?? "", team_a_runs: s(r?.team_a_runs), team_a_wickets: s(r?.team_a_wickets),
    team_a_overs: s(r?.team_a_overs), team_b_runs: s(r?.team_b_runs), team_b_wickets: s(r?.team_b_wickets), team_b_overs: s(r?.team_b_overs),
    summary: r?.summary ?? "", player_of_match_name: r?.player_of_match_name ?? "", highlights: r?.highlights ?? "", highlights_url: r?.highlights_url ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [busy, start] = useTransition();
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((x) => ({ ...x, [k]: e.target.value }));
  const ta = teams.find((t) => t.id === fixture.team_a_id);
  const tb = teams.find((t) => t.id === fixture.team_b_id);
  return (
    <Dialog open onClose={onClose} title={`Result: ${ta?.name} v ${tb?.name}`} size="lg">
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        start(async () => { const res = await saveResult(fixture.id, v); if (res.ok) { toast.success(res.message); onClose(); router.refresh(); } else { setErrors(res.fieldErrors ?? {}); toast.error(res.error); } });
      }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Outcome" htmlFor="rs-type"><Select id="rs-type" value={v.result_type} onChange={set("result_type")}>{RESULT_TYPES.map((t) => <option key={t} value={t}>{t === "normal" ? "A team won" : label(t)}</option>)}</Select></Field>
          {v.result_type === "normal" && (
            <Field label="Winner" htmlFor="rs-winner" error={errors.winner_team_id}><Select id="rs-winner" value={v.winner_team_id} onChange={set("winner_team_id")}><option value="">Choose</option>{[ta, tb].map((t) => t && <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
          )}
        </div>
        {(["a", "b"] as const).map((side) => (
          <fieldset key={side} className="grid grid-cols-3 gap-3">
            <legend className="mb-2 text-sm font-semibold">{side === "a" ? ta?.name : tb?.name} innings</legend>
            <Field label="Runs" htmlFor={`rs-${side}-r`} error={errors[`team_${side}_runs`]}><Input id={`rs-${side}-r`} type="number" min={0} value={v[`team_${side}_runs`]} onChange={set(`team_${side}_runs`)} /></Field>
            <Field label="Wickets" htmlFor={`rs-${side}-w`} error={errors[`team_${side}_wickets`]}><Input id={`rs-${side}-w`} type="number" min={0} max={10} value={v[`team_${side}_wickets`]} onChange={set(`team_${side}_wickets`)} /></Field>
            <Field label="Overs" htmlFor={`rs-${side}-o`} error={errors[`team_${side}_overs`]} hint={`Max ${overs}, e.g. 9.4`}><Input id={`rs-${side}-o`} inputMode="decimal" value={v[`team_${side}_overs`]} onChange={set(`team_${side}_overs`)} /></Field>
          </fieldset>
        ))}
        <p className="text-xs text-steel">Net run rate treats a team bowled out as having used its full {overs} overs.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Summary" htmlFor="rs-sum" hint="e.g. Titans won by 6 wickets"><Input id="rs-sum" value={v.summary} onChange={set("summary")} /></Field>
          <Field label="Player of the match" htmlFor="rs-pom"><Input id="rs-pom" value={v.player_of_match_name} onChange={set("player_of_match_name")} /></Field>
        </div>
        <Field label="Highlights" htmlFor="rs-hl"><Textarea id="rs-hl" rows={3} value={v.highlights} onChange={set("highlights")} /></Field>
        <Field label="Highlights video link" htmlFor="rs-url" error={errors.highlights_url}><Input id="rs-url" type="url" value={v.highlights_url} onChange={set("highlights_url")} /></Field>
        <div className="flex justify-between border-t border-line pt-4">
          <div>{r && <Button type="button" variant="ghost" onClick={() => start(async () => { const x = await deleteResult(fixture.id); if (x.ok) { toast.success(x.message); onClose(); router.refresh(); } else toast.error(x.error); })}>Remove result</Button>}</div>
          <div className="flex gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Save result</Button></div>
        </div>
      </form>
    </Dialog>
  );
}
