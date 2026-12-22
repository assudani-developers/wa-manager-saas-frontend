import "./globals.css";
import { Hanken_Grotesk, Marcellus } from "next/font/google";
import SidebarNav from "./components/SidebarNav";
import AuthGuard from "./components/AuthGuard";
import AppFooter from "./components/AppFooter";
import ClientSwitcher from "./components/ClientSwitcher";
import NetworkStatusBanner from "./components/NetworkStatusBanner";
import { ToastProvider } from "./components/ToastProvider";
import brand from "./lib/brand";

const API_URL = (process.env.NEXT_PUBLIC_API_URL || "https://wa-kapil.piyushassudani.in").replace(/\/+$/, "");

// Runs before the first paint, so a closed menu does not flash open
const MENU_SCRIPT = `try{if(localStorage.getItem("menu_closed")==="1")document.documentElement.dataset.menu="closed"}catch(e){}`;

// Marcellus echoes the flared lettering of the Assudani mark; Hanken Grotesk does the reading work
const display = Marcellus({ subsets: ["latin"], weight: "400", display: "swap", variable: "--font-display" });
const body = Hanken_Grotesk({ subsets: ["latin", "latin-ext"], display: "swap", variable: "--font-body" });

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export const metadata = {
  title: { default: brand.name, template: `%s | ${brand.name}` },
  description: `${brand.tagline}. By ${brand.company}.`,
  icons: {
    icon: "/logo-mark.webp",
    shortcut: "/favicon.ico?v=2",
    apple: "/logo-mark.webp",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`} style={{ height: "100%", overflow: "hidden" }} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href={API_URL} crossOrigin="anonymous" />
        <script dangerouslySetInnerHTML={{ __html: MENU_SCRIPT }} />
      </head>
      <body style={{ margin: 0, height: "100%", overflow: "hidden" }}>
        <ToastProvider>
          <div className="app-layout" style={{ display: "flex", height: "100dvh", overflow: "hidden" }}>
            <SidebarNav />
            <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
              <NetworkStatusBanner />
              <ClientSwitcher />
              <div style={{ flex: 1, minWidth: 0, overflow: "hidden", display: "flex", flexDirection: "column" }}>
                <AuthGuard>
                  {children}
                </AuthGuard>
              </div>
              <AppFooter />
            </div>
          </div>
        </ToastProvider>
      </body>
    </html>
  );
}
