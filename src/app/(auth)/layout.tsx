import { LocaleSwitch } from "@/features/shell/locale-switch";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-md content-start gap-6 px-4 py-6 sm:content-center">
      <div className="flex items-center justify-between">
        <span className="font-semibold">Service CRM</span>
        <LocaleSwitch />
      </div>
      <div className="grid gap-4 rounded-xl border bg-card p-5">{children}</div>
    </main>
  );
}
