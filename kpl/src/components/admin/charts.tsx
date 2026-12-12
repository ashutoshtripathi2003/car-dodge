"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";

// Validated against the console surface (#0a1330): lightness band, CVD separation and 3:1 contrast all pass.
export const VIZ = { primary: "#c4952c", secondary: "#7088c8", grid: "#1d2a52", axis: "#8f9bb8", surface: "#0a1330" };

const axisProps = { stroke: VIZ.grid, tick: { fill: VIZ.axis, fontSize: 12 }, tickLine: false } as const;

function Tip({ active, payload, label, format }: Partial<TooltipContentProps<number, string>> & { format?: (v: number) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-ink/95 px-3 py-2 text-xs shadow-xl">
      <p className="mb-1 font-semibold text-paper">{label}</p>
      {payload.map((p) => (
        <p key={String(p.dataKey)} className="flex items-center gap-2 text-mist">
          <span className="size-2 rounded-sm" style={{ background: p.color }} aria-hidden />
          {p.name}: <span className="font-semibold text-paper tabular">{format ? format(Number(p.value)) : p.value}</span>
        </p>
      ))}
    </div>
  );
}

export function RegistrationsChart({ data }: { data: { day: string; label: string; count: number }[] }) {
  return (
    <div className="h-56" role="img" aria-label={`Registrations per day over the last 30 days, ${data.reduce((a, d) => a + d.count, 0)} in total`}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={VIZ.grid} strokeDasharray="2 4" />
          <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={24} />
          <YAxis {...axisProps} allowDecimals={false} axisLine={false} width={44} />
          <Tooltip content={<Tip />} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
          <Bar dataKey="count" name="Registrations" fill={VIZ.primary} radius={[4, 4, 0, 0]} maxBarSize={16} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PurseChart({ data, currency }: { data: { name: string; spent: number; remaining: number }[]; currency: string }) {
  const fmt = (v: number) => `${currency}${new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(v)}`;
  return (
    <div>
      <div className="mb-3 flex gap-5 text-xs text-mist">
        <span className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: VIZ.primary }} />Spent</span>
        <span className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: VIZ.secondary }} />Remaining</span>
      </div>
      <div style={{ height: Math.max(120, data.length * 38) }} role="img" aria-label="Purse spent and remaining for each team">
        <ResponsiveContainer>
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 8, left: 0, bottom: 0 }} barCategoryGap={10}>
            <CartesianGrid horizontal={false} stroke={VIZ.grid} strokeDasharray="2 4" />
            <XAxis type="number" {...axisProps} tickFormatter={fmt} />
            <YAxis type="category" dataKey="name" {...axisProps} axisLine={false} width={64} />
            <Tooltip content={<Tip format={fmt} />} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
            <Bar dataKey="spent" name="Spent" stackId="p" fill={VIZ.primary} stroke={VIZ.surface} strokeWidth={2} />
            <Bar dataKey="remaining" name="Remaining" stackId="p" fill={VIZ.secondary} stroke={VIZ.surface} strokeWidth={2} radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
