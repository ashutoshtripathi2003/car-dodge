"use client";
import { useActionState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { sendContactMessage } from "./actions";

export function ContactForm() {
  const [state, action, pending] = useActionState(sendContactMessage, null);
  if (state?.ok) {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-success/40 bg-success/10 p-6">
        <CheckCircle2 className="size-6 shrink-0 text-success" aria-hidden />
        <p>{state.message}</p>
      </div>
    );
  }
  const fe = state && !state.ok ? state.fieldErrors : undefined;
  return (
    <form action={action} className="grid gap-5 sm:grid-cols-2" noValidate>
      <Field label="Your name" htmlFor="name" error={fe?.name} required>
        <Input id="name" name="name" autoComplete="name" required aria-invalid={!!fe?.name} />
      </Field>
      <Field label="Email" htmlFor="email" error={fe?.email} required>
        <Input id="email" name="email" type="email" autoComplete="email" required aria-invalid={!!fe?.email} />
      </Field>
      <Field label="Phone" htmlFor="phone" error={fe?.phone}>
        <Input id="phone" name="phone" type="tel" autoComplete="tel" />
      </Field>
      <Field label="Subject" htmlFor="subject" error={fe?.subject} required>
        <Input id="subject" name="subject" required aria-invalid={!!fe?.subject} />
      </Field>
      <Field label="Message" htmlFor="message" error={fe?.message} required className="sm:col-span-2">
        <Textarea id="message" name="message" rows={6} required aria-invalid={!!fe?.message} />
      </Field>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      {state && !state.ok && <p role="alert" className="text-sm text-danger sm:col-span-2">{state.error}</p>}
      <div className="sm:col-span-2">
        <Button type="submit" size="lg" loading={pending}>
          Send message
        </Button>
      </div>
    </form>
  );
}
