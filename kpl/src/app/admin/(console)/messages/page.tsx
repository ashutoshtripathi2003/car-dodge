import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, Panel, EmptyState } from "@/components/ui/misc";
import { MessageList } from "./client";

export const metadata: Metadata = { title: "Messages" };

export default async function MessagesAdmin() {
  await requireAdmin("manage_content");
  const supabase = await createClient();
  const { data } = await supabase.from("contact_messages").select("*").order("created_at", { ascending: false }).limit(200);
  const unread = data?.filter((m) => !m.is_read).length ?? 0;
  return (
    <>
      <PageHeader title="Messages" description={`Sent through the website contact form. ${unread} unread.`} />
      <Panel>{data?.length ? <MessageList messages={data} /> : <EmptyState title="No messages">Messages from the Contact page will appear here.</EmptyState>}</Panel>
    </>
  );
}
