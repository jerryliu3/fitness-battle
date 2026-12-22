"use client";

import { useId, type ButtonHTMLAttributes, type ReactNode } from "react";
import { AppHeading, AppParagraph, SectionHeader } from "@/ui/section";
import { Sheet } from "@/ui/sheet";
import "./admin-primitives.css";

export type AdminNoticeTone = "info" | "success" | "warning" | "error";
export type AdminFeedback = { message: string; tone: AdminNoticeTone };

export function AdminButton({ variant = "secondary", className = "", type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" }) {
  return <button {...props} type={type} className={`admin-button is-${variant} ${className}`} />;
}

/** Keep table semantics, and make the overflow region keyboard-scrollable. */
export function AdminTable({ ariaLabel, children }: { ariaLabel: string; children: ReactNode }) {
  return <div className="admin-table-scroll" role="region" aria-label={ariaLabel + " table region"} tabIndex={0}>
    <table className="admin-table" aria-label={ariaLabel}>{children}</table>
  </div>;
}

export function AdminFilterBar({ children, label = "Filters and actions" }: { children: ReactNode; label?: string }) {
  return <div className="admin-filter-bar" role="group" aria-label={label}>{children}</div>;
}

export function AdminDetailPanel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  const id = useId();
  return <section className="admin-detail-panel" aria-labelledby={id}>
    <SectionHeader id={id} title={title} action={action} />{children}
  </section>;
}

export function AdminFormSection({ title, children }: { title: string; children: ReactNode }) {
  return <fieldset className="admin-form-section"><legend>{title}</legend>{children}</fieldset>;
}

export function AdminNotice({ message, tone }: AdminFeedback) {
  return <div className={`admin-notice is-${tone}`}>
    <AppParagraph role={tone === "error" ? "alert" : "status"}>{message}</AppParagraph>
  </div>;
}

export function AdminEmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <div className="admin-empty-state"><AppHeading level={3} role="heading">{title}</AppHeading>
    {description && <AppParagraph>{description}</AppParagraph>}{action && <div>{action}</div>}
  </div>;
}

export function AdminConfirmDialog({ open, title, description, confirmLabel, onCancel, onConfirm }: {
  open: boolean; title: string; description: string; confirmLabel: string; onCancel: () => void; onConfirm: () => void;
}) {
  return <Sheet open={open} title={title} body={description} onClose={onCancel}>
    <div className="admin-confirm-actions">
      <AdminButton onClick={onCancel}>Cancel</AdminButton>
      <AdminButton variant="primary" onClick={onConfirm}>{confirmLabel}</AdminButton>
    </div>
  </Sheet>;
}

export function AdminRequestFeedback({ receipt, notice, busy }: { receipt: AdminFeedback | null; notice: AdminFeedback | null; busy: boolean }) {
  return <div className="admin-request-feedback">
    {receipt && <AdminNotice {...receipt} />}
    {notice && <AdminNotice {...notice} />}
    {busy && <AppParagraph role="status" className="admin-request-pending">Working…</AppParagraph>}
  </div>;
}
