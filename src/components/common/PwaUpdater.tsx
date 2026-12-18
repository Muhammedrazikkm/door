import { useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { Workbox } from "workbox-window";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function PwaUpdater() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [wb, setWb] = useState<Workbox | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if ("serviceWorker" in navigator && import.meta.env.PROD) {
      const workbox = new Workbox("/sw.js");
      workbox.addEventListener("waiting", () => {
        setNeedRefresh(true);
      });
      workbox.register().catch(() => {});
      setWb(workbox);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  const handleUpdate = () => {
    if (!wb) return;
    wb.addEventListener("controlling", () => window.location.reload());
    wb.messageSkipWaiting();
  };

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  if (!needRefresh && !installPrompt) return null;

  return (
    <div className="no-print fixed bottom-4 left-4 z-50 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 shadow-lg">
      {needRefresh && (
        <>
          <span className="text-xs font-medium">A new version of NestDoor is available.</span>
          <Button size="sm" onClick={handleUpdate}>
            <RefreshCw className="h-3.5 w-3.5" /> Update Now
          </Button>
        </>
      )}
      {installPrompt && !needRefresh && (
        <>
          <span className="text-xs font-medium">Install NestDoor App</span>
          <Button size="sm" variant="outline" onClick={handleInstall}>
            <Download className="h-3.5 w-3.5" /> Install
          </Button>
        </>
      )}
    </div>
  );
}
