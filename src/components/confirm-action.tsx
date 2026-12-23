"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";

/** A button that asks before it runs a server action. */
export function ConfirmAction({ label, title, hint, fields, action, variant = "destructive", size, icon }: {
  label: string;
  /** Shown instead of the label, which is then only read aloud. */
  icon?: ReactNode;
  title: string;
  hint: string;
  fields: Record<string, string>;
  action: (form: FormData) => Promise<void>;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
}) {
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant={variant} size={size} aria-label={icon ? label : undefined} />}>{icon ?? label}</DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{hint}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>{t("cancel")}</DialogClose>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const form = new FormData();
                for (const [key, value] of Object.entries(fields)) form.set(key, value);
                await action(form);
                setOpen(false);
              })
            }
          >
            {label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
