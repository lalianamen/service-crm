"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Camera, FileText, Paperclip, Trash2 } from "lucide-react";
import { ConfirmAction } from "@/components/confirm-action";
import { Button } from "@/components/ui/button";
import { fileStages, fileTypes, type FileStage } from "@/schemas/file";
import { deleteFile, finishUpload, startUpload } from "@/server/file-actions";
import type { JobFile } from "@/server/files";
import type { ErrorCode } from "@/server/result";
import { prepare } from "./shrink";

type Sending = { key: string; file: File; stage: FileStage; error?: ErrorCode };

async function put(url: string, body: Blob, type: string) {
  const response = await fetch(url, { method: "PUT", body, headers: { "Content-Type": type } });
  if (!response.ok) throw new Error("upload");
}

async function send(jobId: string, file: File, stage: FileStage): Promise<ErrorCode | undefined> {
  try {
    const ready = await prepare(file);
    if (!ready) return "bad_file";
    const id = crypto.randomUUID();
    const started = await startUpload({ id, jobId, stage, name: ready.name.slice(-200), type: ready.type, size: ready.body.size, preview: ready.preview?.size ?? null });
    if ("error" in started) return started.error;
    await Promise.all([
      put(started.links.file, ready.body, ready.type),
      started.links.preview && ready.preview ? put(started.links.preview, ready.preview, "image/jpeg") : null,
    ]);
    return (await finishUpload(id)).error;
  } catch {
    return "upload_failed";
  }
}

/** Photos before and after the work, and other files. */
export function JobFiles({ jobId, files, canAdd }: { jobId: string; files: JobFile[]; canAdd: boolean }) {
  const t = useTranslations("files");
  const errors = useTranslations("errors");
  const router = useRouter();
  const [sending, setSending] = useState<Sending[]>([]);
  const inputs = useRef<Partial<Record<FileStage, HTMLInputElement | null>>>({});

  const upload = async (list: Sending[]) => {
    const keys = new Set(list.map((s) => s.key));
    setSending((all) => [...all.filter((s) => !keys.has(s.key)), ...list.map((s) => ({ ...s, error: undefined }))]);
    // one after another: a phone on a weak connection does not lose all of them at once
    for (const one of list) {
      const error = await send(jobId, one.file, one.stage);
      setSending((all) => (error ? all.map((s) => (s.key === one.key ? { ...s, error } : s)) : all.filter((s) => s.key !== one.key)));
      if (!error) router.refresh();
    }
  };
  const remove = (file: JobFile) =>
    file.mine && canAdd && (
      <ConfirmAction
        variant="secondary"
        size="icon"
        icon={<Trash2 aria-hidden />}
        label={t("delete")}
        title={t("deleteConfirm", { name: file.name })}
        hint={t("deleteHint")}
        fields={{ id: file.id }}
        action={deleteFile}
      />
    );

  return (
    <div className="grid gap-5">
      {fileStages.map((stage) => {
        const own = files.filter((f) => f.stage === stage);
        const waiting = sending.filter((s) => s.stage === stage);
        const photos = stage !== "file";
        if (!canAdd && !own.length) return null;
        return (
          <section key={stage} aria-label={t(stage)} className="grid gap-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-medium">{t(stage)}</h3>
              {canAdd && (
                <>
                  <input
                    ref={(node) => {
                      inputs.current[stage] = node;
                    }}
                    type="file"
                    multiple
                    hidden
                    aria-label={t(`add_${stage}`)}
                    accept={photos ? "image/*" : Object.keys(fileTypes).map((e) => `.${e}`).join(",")}
                    onChange={(event) => {
                      const chosen = [...(event.target.files ?? [])].map((file) => ({ key: crypto.randomUUID(), file, stage }));
                      event.target.value = "";
                      if (chosen.length) void upload(chosen);
                    }}
                  />
                  <Button type="button" variant="outline" onClick={() => inputs.current[stage]?.click()}>
                    {photos ? <Camera aria-hidden /> : <Paperclip aria-hidden />}
                    {t(`add_${stage}`)}
                  </Button>
                </>
              )}
            </div>
            {own.some((f) => f.has_preview) && (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {own.filter((f) => f.has_preview).map((file) => (
                  <li key={file.id} className="relative overflow-hidden rounded-lg border bg-muted">
                    <a href={`/files/${file.id}`} target="_blank" className="block outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50">
                      {/* eslint-disable-next-line @next/next/no-img-element -- private: must not pass through the shared image cache */}
                      <img src={`/files/${file.id}?preview`} alt={file.name} loading="lazy" className="aspect-square w-full object-cover" />
                    </a>
                    <span className="absolute right-1 bottom-1">{remove(file)}</span>
                  </li>
                ))}
              </ul>
            )}
            {own.some((f) => !f.has_preview) && (
              <ul className="divide-y rounded-lg border">
                {own.filter((f) => !f.has_preview).map((file) => (
                  <li key={file.id} className="flex items-center gap-2 pr-1">
                    <a href={`/files/${file.id}`} target="_blank" className="flex min-h-12 min-w-0 flex-1 items-center gap-2 px-3 text-primary underline underline-offset-4">
                      <FileText className="size-5 shrink-0" aria-hidden />
                      <span className="min-w-0 break-words">{file.name}</span>
                    </a>
                    {remove(file)}
                  </li>
                ))}
              </ul>
            )}
            {waiting.map((s) => (
              <div key={s.key} role={s.error ? "alert" : "status"} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
                <span className="min-w-0 break-words">
                  {s.file.name}
                  <span className={s.error ? "block text-destructive" : "block text-muted-foreground"}>{s.error ? errors(s.error) : t("sending")}</span>
                </span>
                {s.error && (
                  <span className="flex gap-2">
                    <Button type="button" size="sm" onClick={() => void upload([s])}>{errors("retry")}</Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setSending((all) => all.filter((x) => x.key !== s.key))}>{t("dismiss")}</Button>
                  </span>
                )}
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
