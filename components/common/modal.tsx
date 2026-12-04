"use client";

import type { ReactNode } from "react";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export function Modal({
  title,
  description,
  onClose,
  children,
  footer,
  wide,
  size,
}: {
  title: string;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** "full": casi toda la pantalla, sin relleno; el contenido maneja su propio scroll (formularios por pasos). */
  size?: "full";
}) {
  const full = size === "full";
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className={cn(
          full
            ? "flex h-[calc(100dvh-2rem)] max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl"
            : "max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto p-6",
          !full && (wide ? "sm:max-w-4xl" : "sm:max-w-lg"),
        )}
      >
        <DialogHeader className={full ? "border-b px-6 py-4 pr-12" : "pr-8"}>
          <DialogTitle className="text-lg font-semibold">{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className={full ? "min-h-0 min-w-0 flex-1" : "min-w-0"}>{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t pt-4">{footer}</div>}
      </DialogContent>
    </Dialog>
  );
}
