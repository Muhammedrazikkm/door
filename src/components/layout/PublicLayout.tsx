import { useState } from "react";
import { Link, Outlet } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Menu, QrCode, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LanguageSwitcher, ThemeToggle } from "@/components/common/CommonControls";
import { useAuthStore } from "@/stores/authStore";

export function PublicLayout() {
  const { t } = useTranslation();
  const { user, profile } = useAuthStore();
  const [mobileOpen, setMobileOpen] = useState(false);
  const isSignedIn = Boolean(user && !profile?.is_anonymous);

  const navLinks = [
    { to: "/features", label: t("nav.features") },
    { to: "/how-it-works", label: t("nav.howItWorks") },
    { to: "/use-cases", label: t("nav.useCases") },
    { to: "/security", label: t("nav.security") },
    { to: "/faq", label: t("nav.faq") },
    { to: "/help", label: t("nav.help") },
  ];

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
        <div className="container flex h-16 items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2 font-bold text-lg text-primary">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <QrCode className="h-5 w-5" />
            </span>
            <span>NestDoor</span>
          </Link>

          <nav className="hidden items-center gap-5 lg:flex" aria-label="Main navigation">
            {navLinks.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="hidden items-center gap-2 md:flex">
            <LanguageSwitcher compact />
            <ThemeToggle />
            {isSignedIn ? (
              <Button asChild size="sm">
                <Link to="/dashboard">{t("nav.dashboard")}</Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link to="/login">{t("nav.login")}</Link>
                </Button>
                <Button asChild size="sm">
                  <Link to="/register">{t("nav.register")}</Link>
                </Button>
              </>
            )}
          </div>

          <div className="flex items-center gap-1 md:hidden">
            <LanguageSwitcher compact />
            <ThemeToggle />
            <Button
              variant="ghost"
              size="icon"
              aria-label="Toggle menu"
              onClick={() => setMobileOpen((v) => !v)}
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>
          </div>
        </div>

        {mobileOpen && (
          <div className="border-t bg-background p-4 md:hidden">
            <nav className="flex flex-col gap-3">
              {navLinks.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg px-2 py-1.5 text-sm font-medium hover:bg-muted"
                >
                  {item.label}
                </Link>
              ))}
              <div className="mt-2 flex gap-2 border-t pt-3">
                {isSignedIn ? (
                  <Button asChild className="w-full" onClick={() => setMobileOpen(false)}>
                    <Link to="/dashboard">{t("nav.dashboard")}</Link>
                  </Button>
                ) : (
                  <>
                    <Button asChild variant="outline" className="flex-1" onClick={() => setMobileOpen(false)}>
                      <Link to="/login">{t("nav.login")}</Link>
                    </Button>
                    <Button asChild className="flex-1" onClick={() => setMobileOpen(false)}>
                      <Link to="/register">{t("nav.register")}</Link>
                    </Button>
                  </>
                )}
              </div>
            </nav>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t bg-muted/40 py-10">
        <div className="container grid gap-8 md:grid-cols-4">
          <div>
            <div className="flex items-center gap-2 font-bold text-primary">
              <QrCode className="h-5 w-5" />
              <span>NestDoor</span>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">{t("tagline")}</p>
            <p className="mt-2 text-xs text-muted-foreground">https://door.nestmategroup.online</p>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold">Product</h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li><Link to="/features" className="hover:text-foreground">Features</Link></li>
              <li><Link to="/how-it-works" className="hover:text-foreground">How It Works</Link></li>
              <li><Link to="/use-cases" className="hover:text-foreground">Use Cases</Link></li>
              <li><Link to="/security" className="hover:text-foreground">Security & Privacy</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold">Support</h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li><Link to="/faq" className="hover:text-foreground">FAQ</Link></li>
              <li><Link to="/help" className="hover:text-foreground">Help Centre</Link></li>
              <li><Link to="/about" className="hover:text-foreground">About</Link></li>
              <li><Link to="/contact" className="hover:text-foreground">Contact</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="mb-3 text-sm font-semibold">Legal</h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li><Link to="/privacy" className="hover:text-foreground">Privacy Policy</Link></li>
              <li><Link to="/terms" className="hover:text-foreground">Terms & Conditions</Link></li>
              <li><Link to="/acceptable-use" className="hover:text-foreground">Acceptable Use Policy</Link></li>
              <li><Link to="/cookies" className="hover:text-foreground">Cookie Policy</Link></li>
              <li><Link to="/accessibility" className="hover:text-foreground">Accessibility Statement</Link></li>
            </ul>
          </div>
        </div>
        <div className="container mt-8 border-t pt-6 text-center text-xs text-muted-foreground">
          © {new Date().getFullYear()} NestDoor. Built for zero-cost privacy-first visitor communication. Not an emergency service.
        </div>
      </footer>
    </div>
  );
}
