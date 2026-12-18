import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Bell,
  Building2,
  Camera,
  Check,
  Lock,
  MessageSquare,
  Mic,
  Package,
  Phone,
  Printer,
  QrCode,
  Shield,
  Users,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageMeta } from "@/components/common/ErrorBoundary";
import { InteractiveDemo } from "./InteractiveDemo";

const USE_CASES = [
  "Individual houses",
  "Apartments",
  "Villas",
  "Offices",
  "Shops",
  "Hostels",
  "Holiday homes",
  "Rental properties",
  "Warehouses",
  "Small businesses",
  "Gated properties",
];

export function HomePage() {
  const { t } = useTranslation();

  return (
    <div>
      <PageMeta
        title="NestDoor – Free Smart QR Doorbell & Visitor Communication Platform"
        description="Free QR code doorbell without hardware. Receive digital doorbell rings, live chat, voice messages, video notes, photos, and parcel delivery updates."
        canonicalPath="/"
      />

      {/* Hero */}
      <section className="relative overflow-hidden border-b bg-gradient-to-b from-primary/10 via-background to-background py-16 md:py-24">
        <div className="container grid items-center gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <Badge variant="outline" className="border-primary/40 bg-primary/5 text-primary">
              {t("hero.badge")}
            </Badge>
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">
              {t("hero.title")}
            </h1>
            <p className="max-w-2xl text-base text-muted-foreground sm:text-lg">
              {t("hero.subtitle")}
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link to="/register">{t("hero.ctaPrimary")}</Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <a href="#demo">{t("hero.ctaDemo")}</a>
              </Button>
            </div>
            <div className="flex flex-wrap gap-4 pt-2 text-xs text-muted-foreground">
              <span className="flex items-center gap-1"><Check className="h-4 w-4 text-primary" /> No physical hardware</span>
              <span className="flex items-center gap-1"><Check className="h-4 w-4 text-primary" /> Private phone numbers hidden</span>
              <span className="flex items-center gap-1"><Check className="h-4 w-4 text-primary" /> Multi-language & RTL support</span>
            </div>
          </div>
          <div className="lg:col-span-5">
            <Card className="border-primary/20 shadow-xl">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <QrCode className="h-5 w-5 text-primary" />
                  How NestDoor Works in 4 Steps
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">1</span>
                  <div>
                    <p className="font-semibold">Register Your Property</p>
                    <p className="text-xs text-muted-foreground">Add your home, office, or shop and invite family or staff members.</p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">2</span>
                  <div>
                    <p className="font-semibold">Print & Place Your Entrance QR Poster</p>
                    <p className="text-xs text-muted-foreground">Customize A4/A5/A6/Letter posters with zero private phone numbers encoded.</p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">3</span>
                  <div>
                    <p className="font-semibold">Visitor Scans With Any Phone Camera</p>
                    <p className="text-xs text-muted-foreground">No app install or visitor sign-up required. Enter name & select purpose.</p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">4</span>
                  <div>
                    <p className="font-semibold">Connect Instantly From Anywhere</p>
                    <p className="text-xs text-muted-foreground">Answer doorbell rings, chat, and exchange voice, video, or photo notes from anywhere.</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* Interactive Demo */}
      <section id="demo" className="container py-14">
        <div className="mb-6 max-w-2xl">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Try the Interactive Product Preview</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Explore how the printed entrance QR code transitions into the mobile visitor portal.
          </p>
        </div>
        <InteractiveDemo />
      </section>

      {/* Features */}
      <section className="border-y bg-muted/30 py-14">
        <div className="container">
          <div className="mb-8 max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Everything Needed at Your Doorstep</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Designed to run smoothly in any modern mobile or desktop browser with strong privacy and zero extra hardware.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: Bell, title: "Digital Doorbell", desc: "Instant alerts with cooldown protection and one-tap acknowledgement." },
              { icon: MessageSquare, title: "Real-Time Messaging", desc: "Two-way encrypted-in-transit chat with quick replies and read status." },
              { icon: Phone, title: "Live Audio Calls", desc: "Direct browser-to-browser audio calls where supported, with single-responder answering." },
              { icon: Video, title: "Live Video Calls", desc: "Adaptive video calls with camera switching and instant fallback to recorded notes." },
              { icon: Mic, title: "Voice Messages", desc: "60-second recorded voice notes when live calls are unanswered." },
              { icon: Camera, title: "Video & Photo Notes", desc: "Compressed parcel proof photos and short 30-second video clips." },
              { icon: Package, title: "Delivery Mode", desc: "Structured courier/food drop-off workflow and homeowner instructions." },
              { icon: Users, title: "Family & Team Roles", desc: "Invite relatives or receptionists with granular per-member permissions." },
            ].map((f) => (
              <Card key={f.title}>
                <CardHeader className="pb-2">
                  <f.icon className="mb-2 h-6 w-6 text-primary" />
                  <CardTitle className="text-base">{f.title}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted-foreground">{f.desc}</CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Privacy Benefits */}
      <section className="container py-14">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="space-y-4">
            <Badge variant="outline">Privacy-First Architecture</Badge>
            <h2 className="text-2xl font-bold sm:text-3xl">Your Phone Number & Occupancy Stay Private</h2>
            <p className="text-sm text-muted-foreground">
              Traditional paper door notes expose your personal mobile number to passers-by and advertise when nobody is home. NestDoor keeps phone numbers, email addresses, physical addresses, and availability schedules strictly hidden unless you choose otherwise.
            </p>
            <ul className="space-y-2 text-sm">
              <li className="flex items-center gap-2"><Lock className="h-4 w-4 text-primary" /> QR codes contain only a cryptographically random public ID.</li>
              <li className="flex items-center gap-2"><Shield className="h-4 w-4 text-primary" /> Automatic media expiration (default 7 days) protects free-tier storage and privacy.</li>
              <li className="flex items-center gap-2"><Printer className="h-4 w-4 text-primary" /> Compromise or regenerate any entrance QR code in one click.</li>
            </ul>
          </div>
          <div className="rounded-2xl border bg-muted/20 p-6">
            <h3 className="mb-4 flex items-center gap-2 text-lg font-semibold">
              <Building2 className="h-5 w-5 text-primary" />
              Built for Every Property Type
            </h3>
            <div className="flex flex-wrap gap-2">
              {USE_CASES.map((u) => (
                <Badge key={u} variant="secondary" className="px-3 py-1 text-xs">
                  {u}
                </Badge>
              ))}
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              Manage multiple properties and separate entrance QR codes (main gate, back door, delivery entrance, office reception) from one dashboard.
            </p>
            <Button asChild variant="link" className="mt-2 px-0">
              <Link to="/use-cases">Explore all use cases →</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t bg-primary py-14 text-primary-foreground">
        <div className="container flex flex-col items-center justify-between gap-6 text-center md:flex-row md:text-left">
          <div>
            <h2 className="text-2xl font-bold sm:text-3xl">Ready to create your digital QR doorbell?</h2>
            <p className="mt-1 text-sm opacity-90">Free for homeowners. No hardware, no paid SMS, no visitor app install.</p>
          </div>
          <Button asChild size="lg" variant="secondary">
            <Link to="/register">Create Free Account</Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
