"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Speech recognition of the browser. TypeScript does not describe it, and Chrome and Safari still call it by a prefixed name.
type Result = { isFinal: boolean; 0: { transcript: string } };
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<Result> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};
type Speaking = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
const engine = () => (window as Speaking).SpeechRecognition ?? (window as Speaking).webkitSpeechRecognition;
const never = () => () => {};
export const useCanDictate = () => useSyncExternalStore(never, () => Boolean(engine()), () => false);

const problems = { "not-allowed": "blocked", "service-not-allowed": "blocked", "audio-capture": "noMicrophone", network: "network" } as const;
const languages = ["ru-RU", "en-US"] as const;

/** A microphone for a text field: words appear as they are spoken and can be corrected by hand at any moment. Hidden where the browser cannot listen. */
export function Dictation({ read, write, english = false, wide = false }: {
  read: () => string;
  write: (text: string) => void;
  /** The field is for the customer: English unless the person chose another language here. */
  english?: boolean;
  wide?: boolean;
}) {
  const t = useTranslations("dictation");
  const locale = useLocale();
  const can = useCanDictate();
  const [on, setOn] = useState(false);
  const [problem, setProblem] = useState<(typeof problems)[keyof typeof problems]>();
  const [lang, setLang] = useState<(typeof languages)[number]>(english || locale === "en" ? "en-US" : "ru-RU");
  const listening = useRef<Recognition>(null);
  useEffect(() => () => listening.current?.abort(), []);
  if (!can) return null;

  const start = () => {
    const recognition = new (engine()!)();
    recognition.lang = lang;
    recognition.interimResults = true;
    // Chrome on Android repeats every phrase when it listens without an end
    recognition.continuous = !/Android/.test(navigator.userAgent);
    let base = read();
    let from = 0;
    let written = base;
    recognition.onresult = ({ results, resultIndex }) => {
      // typed by hand meanwhile: the typed text stays, and only new words are added to it
      if (read() !== written) [base, from] = [read(), resultIndex];
      const spoken = Array.from(results).slice(from).map((r) => r[0].transcript.trim()).filter(Boolean).join(" ");
      written = [base.trimEnd(), spoken].filter(Boolean).join(base.endsWith("\n") ? "\n" : " ");
      write(written);
    };
    recognition.onerror = ({ error }) => setProblem(problems[error as keyof typeof problems]);
    recognition.onend = () => {
      if (listening.current !== recognition) return;
      listening.current = null;
      setOn(false);
    };
    setProblem(undefined);
    listening.current?.abort();
    listening.current = recognition;
    try {
      recognition.start();
      setOn(true);
    } catch {
      listening.current = null;
    }
  };

  return (
    <div className={cn("flex flex-wrap items-center gap-2", !wide && "justify-end")}>
      <Button type="button" variant={on ? "default" : "outline"} size={wide ? "lg" : "icon"} aria-pressed={on} aria-label={on ? t("stop") : t("start")} title={on ? t("stop") : t("start")}
        onClick={() => (on ? listening.current?.stop() : start())}>
        {on ? <Square className="animate-pulse" aria-hidden /> : <Mic aria-hidden />}{wide && (on ? t("stop") : t("start"))}
      </Button>
      <Button type="button" variant="ghost" size="icon" disabled={on} aria-label={t("language", { name: t(lang) })} title={t("language", { name: t(lang) })}
        onClick={() => setLang(languages[1 - languages.indexOf(lang)])}>
        {lang.slice(0, 2).toUpperCase()}
      </Button>
      {on && <p role="status" className={cn("text-sm text-muted-foreground", !wide && "basis-full text-right")}>{t("listening")}</p>}
      {problem && <p role="alert" className={cn("text-sm text-destructive", !wide && "basis-full text-right")}>{t(problem)}</p>}
    </div>
  );
}
