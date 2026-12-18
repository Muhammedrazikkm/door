import { Link } from "react-router-dom";
import { AlertCircle, HelpCircle, Smartphone, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageMeta } from "@/components/common/ErrorBoundary";

export function HelpCentrePage() {
  return (
    <div className="container max-w-4xl py-12 space-y-6">
      <PageMeta title="Help Centre" description="Guides for printing QR posters, enabling camera/microphone permissions, and installing NestDoor PWA on Android, iPhone, and Desktop." canonicalPath="/help" />
      <h1 className="text-3xl font-bold flex items-center gap-2"><HelpCircle className="h-7 w-7 text-primary" /> Help Centre</h1>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><Smartphone className="h-4 w-4 text-primary" /> Installing on iPhone (iOS PWA)</CardTitle></CardHeader>
          <CardContent className="text-sm text-muted-foreground space-y-2">
            <p>1. Open NestDoor in Safari on your iPhone.</p>
            <p>2. Tap the Share icon and choose <strong>Add to Home Screen</strong>.</p>
            <p>3. Launch NestDoor from your Home Screen and enable Push Notifications in Dashboard → Devices & Push.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Camera & Microphone Permissions</CardTitle></CardHeader>
          <CardContent className="text-sm text-muted-foreground space-y-2">
            <p>Live audio/video calling and voice/video notes require HTTPS and explicit browser permission.</p>
            <p>If you previously denied access, click the lock/site-settings icon in your browser address bar to allow Camera and Microphone.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Printing Scannable QR Posters</CardTitle></CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Use high contrast (dark QR on light background), preserve the white quiet zone border, and test scanning with a phone camera from typical standing distance before laminating.
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <div className="container flex min-h-[65vh] flex-col items-center justify-center py-16 text-center">
      <PageMeta title="Page Not Found" noIndex />
      <AlertCircle className="mb-4 h-12 w-12 text-muted-foreground" />
      <h1 className="text-3xl font-bold">404 – Page Not Found</h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        The page or QR portal you requested does not exist or may have moved.
      </p>
      <div className="mt-6 flex gap-3">
        <Button asChild><Link to="/">Go Home</Link></Button>
        <Button asChild variant="outline"><Link to="/help">Help Centre</Link></Button>
      </div>
    </div>
  );
}

export function OfflinePage() {
  return (
    <div className="container flex min-h-[65vh] flex-col items-center justify-center py-16 text-center">
      <PageMeta title="Offline" noIndex />
      <WifiOff className="mb-4 h-12 w-12 text-amber-500" />
      <h1 className="text-3xl font-bold">You Are Currently Offline</h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        NestDoor requires an internet connection for live doorbell alerts, chat, and media sharing. Reconnect and retry below.
      </p>
      <Button className="mt-6" onClick={() => window.location.reload()}>Retry Connection</Button>
    </div>
  );
}
