import { redirect } from "next/navigation";
import { getAdminContext } from "@/lib/auth";
import { VerifyForm } from "./verify-form";

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const ctx = await getAdminContext();
  if (!ctx) redirect("/admin/login");
  if (!ctx.needsMfa || !ctx.mfaEnrolled) redirect("/admin");
  const { next } = await searchParams;
  const safe = next && next.startsWith("/admin") && !next.startsWith("//") ? next : "/admin";
  return (
    <>
      <h1 className="font-display text-5xl font-extrabold">Two-step verification</h1>
      <p className="mt-2 text-sm text-steel">Enter the 6-digit code from your authenticator app for {ctx.email}.</p>
      <VerifyForm next={safe} />
    </>
  );
}
