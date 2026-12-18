import { useTranslation } from "react-i18next";
import { Globe, Moon, Sun, WifiOff, X, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { SUPPORTED_LANGUAGES } from "@/constants/limits";
import { changeAppLanguage } from "@/locales/i18n";
import { useThemeStore } from "@/stores/themeStore";
import { useToastStore } from "@/stores/toastStore";
import type { AppLanguage } from "@/types/database";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { cn } from "@/utils/cn";

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { i18n } = useTranslation();
  const current = (i18n.language?.slice(0, 2) || "en") as AppLanguage;

  return (
    <div className="inline-flex items-center gap-1.5">
      {!compact && <Globe className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
      <select
        aria-label="Select language"
        value={SUPPORTED_LANGUAGES.some((l) => l.code === current) ? current : "en"}
        onChange={(e) => changeAppLanguage(e.target.value as AppLanguage)}
        className="h-9 rounded-lg border border-input bg-background px-2 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-ring"
      >
        {SUPPORTED_LANGUAGES.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.nativeLabel}
          </option>
        ))}
      </select>
    </div>
  );
}

export function ThemeToggle() {
  const { mode, setMode } = useThemeStore();
  const nextMode = mode === "light" ? "dark" : "light";
  const Icon = mode === "light" ? Sun : Moon;

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`Theme: ${mode}. Switch to ${nextMode}`}
      title={`Switch to ${nextMode} mode`}
      onClick={() => setMode(nextMode)}
    >
      <Icon className="h-4 w-4" />
    </Button>
  );
}

export function OfflineBanner() {
  const { t } = useTranslation();
  const [offline, setOffline] = useState(typeof navigator !== "undefined" ? !navigator.onLine : false);

  useEffect(() => {
    const onOffline = () => setOffline(true);
    const onOnline = () => setOffline(false);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      className="no-print sticky top-0 z-50 flex items-center justify-center gap-2 bg-amber-600 px-4 py-2 text-xs font-medium text-white"
    >
      <WifiOff className="h-4 w-4" />
      <span>{t("common.offline")} — Live calls and messaging require an active connection.</span>
    </div>
  );
}

export function ToastViewport() {
  const { toasts, dismiss } = useToastStore();
  if (toasts.length === 0) return null;

  return (
    <div className="no-print fixed bottom-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0">
      {toasts.map((item) => (
        <div
          key={item.id}
          role="alert"
          className={cn(
            "flex items-start gap-3 rounded-xl border p-4 shadow-lg backdrop-blur",
            item.variant === "destructive"
              ? "border-destructive/50 bg-destructive text-destructive-foreground"
              : item.variant === "success"
                ? "border-emerald-500/40 bg-emerald-950 text-emerald-50"
                : item.variant === "warning"
                  ? "border-amber-500/40 bg-amber-950 text-amber-50"
                  : "bg-card text-card-foreground"
          )}
        >
          {item.variant === "destructive" ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : item.variant === "success" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <div className="flex-1 text-sm">
            <p className="font-semibold">{item.title}</p>
            {item.description && <p className="mt-0.5 text-xs opacity-90">{item.description}</p>}
          </div>
          <button
            type="button"
            onClick={() => dismiss(item.id)}
            className="opacity-70 hover:opacity-100"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
