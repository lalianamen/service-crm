"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { forgetTyping, hasUnsaved, noteSending, noteTyping } from "./unsaved";

/** Asks before any link of the CRM, "Back" included, or a closed tab throws away what was typed. */
export function UnsavedGuard() {
  const t = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [href, setHref] = useState("/");

  useEffect(() => {
    const click = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if ((link.target && link.target !== "_self") || link.hasAttribute("download") || link.origin !== location.origin) return;
      if (link.hash && link.pathname === location.pathname && link.search === location.search) return;
      if (!hasUnsaved()) return;
      // before the link itself hears the click
      event.preventDefault();
      event.stopPropagation();
      setHref(link.pathname + link.search + link.hash);
      setOpen(true);
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (hasUnsaved()) event.preventDefault();
    };
    document.addEventListener("input", noteTyping, true);
    document.addEventListener("submit", noteSending, true);
    document.addEventListener("click", click, true);
    window.addEventListener("beforeunload", unload);
    return () => {
      document.removeEventListener("input", noteTyping, true);
      document.removeEventListener("submit", noteSending, true);
      document.removeEventListener("click", click, true);
      window.removeEventListener("beforeunload", unload);
      forgetTyping();
    };
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{t("leaveTitle")}</DialogTitle>
          <DialogDescription>{t("leaveHint")}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" size="lg" onClick={() => setOpen(false)}>{t("stay")}</Button>
          <Button
            variant="destructive"
            size="lg"
            onClick={() => {
              forgetTyping();
              setOpen(false);
              router.push(href);
            }}
          >
            {t("leave")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
