import type { Metadata } from "next";
import { Archivo, Public_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { FeedbackWidget } from "@/components/FeedbackWidget";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { getSessionUser } from "@/lib/supabase/get-session-user";
import { getSeasonTheme } from "@/lib/data/season-theme";
import { getWardName } from "@/lib/data/ward-settings";

// Type pairing from design.md ("The Ledger"): Archivo (display), Public
// Sans (body), JetBrains Mono (utility -- dates, stage text, ledger
// numerals only, never headings or body copy).
const archivo = Archivo({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-archivo",
  display: "swap",
});

const publicSans = Public_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-public-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

// The browser tab title (and anything else reading page metadata --
// bookmarks, link previews) used to read the app's own generic product
// name, "Ward Meeting OS", on every page that didn't set its own
// override. The user's own report (2026-12-04): "is there a way to
// change the name of the site to something specific about my ward?...
// bookmarks and other things refer to the landing page as dashboard.
// It can confuse some people."
//
// Fixed in two parts. This root layout now reads the same ward name
// everything else already shows (`ward_settings`, admin-editable via
// Table Admin -- see ward-settings.ts) and uses Next's title template:
// a page with no title of its own (most of the app) shows "<ward>
// Ward" outright; a page that sets a plain string title (e.g.
// /dashboard's own "Meeting Dashboard") gets it appended as "Meeting
// Dashboard | <ward> Ward" instead of fully replacing the brand.
// `generateMetadata` (async) replaces the old static `metadata` export
// so this can actually read the ward name -- `getWardName()` is
// wrapped in React's own `cache()`, so calling it again here alongside
// AppHeader's identical call costs nothing extra within the request.
//
// The second part is the landing page itself (app/page.tsx), whose own
// `metadata.title = "Dashboard"` was the literal cause of the bookmark
// confusion -- removed there so it just inherits this layout's default
// instead of overriding it.
export async function generateMetadata(): Promise<Metadata> {
  const wardName = await getWardName();
  const siteName = `${wardName} Ward`;
  return {
    title: { default: siteName, template: `%s | ${siteName}` },
    description: "Ward meeting agendas, assignments, and sacrament program planning.",
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // getSessionUser is wrapped in React's cache(), so this adds zero
  // extra Supabase round trips alongside AppHeader's own call within
  // the same request -- the widget mounts only on pages reached after
  // signing in; the fully public, no-login pages render with no user
  // and simply never get it.
  const { user } = await getSessionUser();
  const season = getSeasonTheme();

  return (
    <html lang="en" data-season={season}>
      <body className={`${archivo.variable} ${publicSans.variable} ${jetbrainsMono.variable} antialiased`}>
        {/* QueryProvider wraps the whole tree so any page can hold its
            data in a client-side cache instead of re-rendering on the
            server for every navigation -- see that component's own
            comment for why this app needed it. It renders no markup of
            its own, so it changes nothing visually. */}
        <QueryProvider>
          {children}
          {user && <FeedbackWidget />}
        </QueryProvider>
      </body>
    </html>
  );
}
