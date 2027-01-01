"use client";
import { useState, type ReactNode } from "react";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { Field, Input, Textarea } from "./field";

/**
 * Confirmation for critical actions. With `requireReason`, the operator must
 * type a reason (stored in the audit log).
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  tone = "gold",
  requireReason,
  reasonLabel = "Reason",
  busy,
  confirmWord,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  tone?: "gold" | "danger" | "ember";
  requireReason?: boolean;
  reasonLabel?: string;
  busy?: boolean;
  /** The person must type this word before the confirm button works. */
  confirmWord?: string;
  children?: ReactNode;
}) {
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const ok = (!requireReason || reason.trim().length >= 3) && (!confirmWord || typed.trim().toUpperCase() === confirmWord);
  return (
    <Dialog
      open={open}
      onClose={() => {
        setReason("");
        setTyped("");
        onClose();
      }}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant={tone}
            loading={busy}
            disabled={!ok}
            onClick={() => {
              onConfirm(reason.trim());
              setReason("");
              setTyped("");
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children || confirmWord || requireReason ? (
        <>
          {children}
          {confirmWord && (
            <Field label={`Type ${confirmWord} to confirm`} htmlFor="confirm-word" required>
              <Input id="confirm-word" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus />
            </Field>
          )}
          {requireReason && (
            <Field label={reasonLabel} htmlFor="confirm-reason" hint="Recorded in the audit log." required>
              <Textarea id="confirm-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-20" autoFocus />
            </Field>
          )}
        </>
      ) : null}
    </Dialog>
  );
}
