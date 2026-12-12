"use client";
import { useState, type ReactNode } from "react";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { Field, Textarea } from "./field";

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
  children?: ReactNode;
}) {
  const [reason, setReason] = useState("");
  const ok = !requireReason || reason.trim().length >= 3;
  return (
    <Dialog
      open={open}
      onClose={() => {
        setReason("");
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
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
      {requireReason && (
        <Field label={reasonLabel} htmlFor="confirm-reason" hint="Recorded in the audit log." required>
          <Textarea id="confirm-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-20" autoFocus />
        </Field>
      )}
    </Dialog>
  );
}
