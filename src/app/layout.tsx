import type { Metadata, Viewport } from "next";
import { Golos_Text } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import "./globals.css";

const golos = Golos_Text({ variable: "--font-golos", subsets: ["latin", "cyrillic"] });

export const metadata: Metadata = {
  title: { default: "Service CRM", template: "%s · Service CRM" },
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Service CRM", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#f3f6f7", viewportFit: "cover" };

export default async function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang={await getLocale()} data-host-badge={process.env.HOST_BADGE || undefined} className={`${golos.variable} h-full antialiased`}>
      <body className="min-h-full pb-(--host-badge) md:pb-0">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
