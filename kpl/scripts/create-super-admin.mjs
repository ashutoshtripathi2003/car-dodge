#!/usr/bin/env node
// Create (or promote) the first Super Admin. There is deliberately no public
// sign-up: run this once from a trusted machine with the service-role key.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run admin:create -- --email you@example.com --name "Your Name"
//
// A strong temporary password is generated and printed once; the account must
// change it at first sign-in.
import { randomBytes } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

function loadEnvFile(file) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnvFile(".env.local");

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = (args.email || "").trim().toLowerCase();
const name = (args.name || "").trim();

if (!url || !key) {
  console.error("Set SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || name.length < 2) {
  console.error('Usage: npm run admin:create -- --email you@example.com --name "Full Name" [--password "..."]');
  process.exit(1);
}

const password =
  args.password ||
  `${randomBytes(12).toString("base64url")}Aa1`;
if (password.length < 12 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
  console.error("Password must be at least 12 characters with upper and lowercase letters and a digit.");
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

let userId;
const { data: created, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
if (error) {
  if (!/already|registered|exists/i.test(error.message)) {
    console.error("Could not create the user:", error.message);
    process.exit(1);
  }
  // Existing auth user: look it up and promote.
  for (let page = 1; !userId && page < 50; page++) {
    const { data } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (!data?.users?.length) break;
    userId = data.users.find((u) => u.email?.toLowerCase() === email)?.id;
  }
  if (!userId) {
    console.error("User exists but could not be found.");
    process.exit(1);
  }
  if (args.password) await supabase.auth.admin.updateUserById(userId, { password });
} else {
  userId = created.user.id;
}

const { error: pErr } = await supabase.from("admin_profiles").upsert(
  { id: userId, email, full_name: name, role: "super_admin", is_active: true, must_change_password: !args.password || args.keep !== "1" },
  { onConflict: "id" },
);
if (pErr) {
  console.error("Could not create the admin profile:", pErr.message);
  process.exit(1);
}
await supabase.rpc("log_audit_as", {
  p_actor_id: null, p_action: "admin.bootstrap_super_admin", p_entity_type: "admin", p_entity_id: userId, p_details: { email }, p_ip: "cli",
});

console.log(`\nSuper Admin ready: ${email}`);
if (!args.password || !error) console.log(`Temporary password: ${password}`);
console.log("Sign in at /admin/login. You will be asked to choose a new password.\n");
