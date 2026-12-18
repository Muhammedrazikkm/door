import { useState } from "react";
import { Link } from "react-router-dom";
import { Building2, CheckCircle2, HelpCircle, Lock, Mail, Phone, QrCode, ShieldCheck, Video } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label, Textarea } from "@/components/ui/input";
import { PageMeta } from "@/components/common/ErrorBoundary";
import { TurnstileWidget } from "@/components/common/TurnstileWidget";
import { env, isSupabaseConfigured } from "@/lib/env";
import { toast } from "@/stores/toastStore";

export function FeaturesPage() {
  const sections = [
    {
      title: "Visitor & Doorbell",
      items: ["Digital doorbell ring with cooldown", "No visitor account or app install", "Mandatory visitor name & purpose", "Optional mobile & email", "Dedicated delivery drop-off workflow"],
    },
    {
      title: "Real-Time & Asynchronous Media",
      items: ["Browser-based audio calling (when enabled)", "Adaptive video calling (when enabled)", "Real-time text chat with quick replies", "60s voice message recorder", "30s video clip recorder & compressed photos"],
    },
    {
      title: "Multi-Property & Family Control",
      items: ["Multiple properties per account", "Unlimited contact book records", "Expiring family/staff invite links", "11 granular per-member permissions", "Atomic single-responder call locking"],
    },
    {
      title: "QR Posters, PWA & Privacy",
      items: ["A4, A5, A6, Letter & Custom poster designer", "English, Malayalam, Hindi & Arabic (RTL)", "Web Push notifications & PWA install", "Private storage buckets & signed URLs", "Automatic 7-day media retention"],
    },
  ];

  return (
    <div className="container py-12">
      <PageMeta title="Features" description="Explore NestDoor features: digital doorbell, live chat, voice and video messages, QR poster designer, delivery mode, and family permissions." canonicalPath="/features" />
      <h1 className="text-3xl font-bold">Platform Features</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">Every feature is built to run within zero-cost browser and free-tier cloud capabilities.</p>
      <div className="mt-8 grid gap-6 md:grid-cols-2">
        {sections.map((sec) => (
          <Card key={sec.title}>
            <CardHeader><CardTitle>{sec.title}</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {sec.items.map((item) => (
                <div key={item} className="flex items-center gap-2 text-sm">
                  <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
                  <span>{item}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function HowItWorksPage() {
  const steps = [
    { icon: Building2, title: "1. Register Property & Members", desc: "Create an account, add your home or workplace, and invite family members or caretakers with specific permissions." },
    { icon: QrCode, title: "2. Generate & Print Entrance QR Posters", desc: "Create separate QR codes for your main gate, front door, or delivery entrance and download printable PDF/PNG posters." },
    { icon: Phone, title: "3. Visitor Scans Without Installing Anything", desc: "Visitors point their phone camera at the QR poster, enter their name and visit reason, and ring the doorbell or send a message." },
    { icon: Video, title: "4. Respond Live or Asynchronously", desc: "Acknowledge doorbell rings, reply in real-time chat, or review recorded voice, video, and parcel photos from anywhere." },
  ];

  return (
    <div className="container py-12">
      <PageMeta title="How It Works" description="Learn how NestDoor turns any printed QR code into a smart digital doorbell in four steps." canonicalPath="/how-it-works" />
      <h1 className="text-3xl font-bold">How NestDoor Works</h1>
      <div className="mt-8 grid gap-6 md:grid-cols-2">
        {steps.map((s) => (
          <Card key={s.title}>
            <CardHeader>
              <s.icon className="mb-2 h-7 w-7 text-primary" />
              <CardTitle>{s.title}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">{s.desc}</CardContent>
          </Card>
        ))}
      </div>
      <div className="mt-8">
        <Button asChild size="lg"><Link to="/register">Get Started Free</Link></Button>
      </div>
    </div>
  );
}

export function UseCasesPage() {
  const cases = [
    { name: "Individual Houses", desc: "Keep your phone number off the gate while answering guests and deliveries remotely." },
    { name: "Apartments", desc: "Give visitors a reliable digital intercom even when building intercom wiring fails." },
    { name: "Villas", desc: "Place distinct QR codes at the main gate, garage, and side entrance." },
    { name: "Offices", desc: "Route reception visitors to multiple staff members with configurable permissions." },
    { name: "Shops", desc: "Let customers notify staff during brief counter breaks or stockroom runs." },
    { name: "Hostels", desc: "Coordinate deliveries and visitor check-ins cleanly at the reception desk." },
    { name: "Holiday Homes", desc: "Stay reachable for maintenance and caretakers without publicly revealing whether anyone is on-site." },
    { name: "Rental Properties", desc: "Update tenant or caretaker recipients without ever reprinting the permanent entrance QR." },
    { name: "Warehouses", desc: "Direct freight and courier drivers to the correct loading bay with photo drop-off proof." },
    { name: "Small Businesses", desc: "Zero hardware intercom cost for clinics, studios, and workshops." },
    { name: "Gated Properties", desc: "Let visitors contact residents from outer perimeter gates before entry." },
  ];

  return (
    <div className="container py-12">
      <PageMeta title="Use Cases" description="NestDoor use cases across houses, apartments, villas, offices, shops, hostels, warehouses, and gated properties." canonicalPath="/use-cases" />
      <h1 className="text-3xl font-bold">Use Cases</h1>
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cases.map((c) => (
          <Card key={c.name}>
            <CardHeader><CardTitle className="text-base">{c.name}</CardTitle></CardHeader>
            <CardContent className="text-sm text-muted-foreground">{c.desc}</CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function SecurityPage() {
  return (
    <div className="container max-w-4xl py-12 space-y-6">
      <PageMeta title="Security & Privacy" description="How NestDoor protects homeowner and visitor data with strict access isolation, private media storage, bot protection, and short-lived sessions." canonicalPath="/security" />
      <h1 className="text-3xl font-bold flex items-center gap-2">
        <ShieldCheck className="h-8 w-8 text-primary" />
        Security & Privacy Architecture
      </h1>
      <p className="text-muted-foreground">
        NestDoor is engineered around strict data minimization, tenant isolation, and transparent browser capability boundaries.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        {[
          { title: "Strict Tenant Isolation", body: "Property owners, family members, and temporary visitors can only access records explicitly permitted for their role and active session." },
          { title: "Private Media Storage", body: "Visitor voice clips, video messages, and photos are stored privately and served only through temporary authorized links." },
          { title: "No Public Occupancy Signals", body: "Availability states control communication routing only and never publicly announce whether a home is empty." },
          { title: "Abuse & Flood Protection", body: "Bot verification, per-QR rate limiting, doorbell cooldowns, and session limits protect your entrance from spam." },
          { title: "Reliable Fallback Options", body: "Even on restrictive mobile or office networks where live calling is unavailable or disabled, recorded voice messages, video clips, photos, and text chat continue working." },
          { title: "Automatic Retention", body: "Recorded media expires after 7 days by default, temporary call signaling is deleted on hangup, and homeowners can delete records or accounts anytime." },
        ].map((card) => (
          <Card key={card.title}>
            <CardHeader><CardTitle className="text-base flex items-center gap-2"><Lock className="h-4 w-4 text-primary" />{card.title}</CardTitle></CardHeader>
            <CardContent className="text-sm text-muted-foreground">{card.body}</CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function FaqPage() {
  const faqs = [
    { q: "Do visitors need to install an app or create an account?", a: "No. Visitors simply scan the QR code with their phone camera and open the web portal in their browser." },
    { q: "Are my phone number and address shown on the QR code?", a: "No. The QR code only encodes a random public identifier URL. Your phone number, email, and address stay private unless you explicitly enable public contact display." },
    { q: "What happens if a live audio or video call cannot connect on a restricted mobile network?", a: "Some mobile or office networks block direct browser-to-browser calls. When live calling is unavailable or disabled, NestDoor lets visitors send recorded voice messages, recorded video messages, photos, and real-time text chat." },
    { q: "Do I have to reprint my QR poster if I change family members or phone settings?", a: "No. Permanent QR codes stay valid across property edits, member changes, and preference updates unless you explicitly regenerate or disable them." },
    { q: "How do push notifications work on iPhone?", a: "On iOS Safari (16.4+), Web Push notifications require adding NestDoor to your Home Screen via Share → Add to Home Screen." },
    { q: "Is NestDoor an emergency service?", a: "No. NestDoor relies on internet connectivity and browser notifications and must never be relied upon for emergency response." },
  ];

  return (
    <div className="container max-w-3xl py-12">
      <PageMeta title="Frequently Asked Questions" description="Answers to common questions about NestDoor QR doorbells, privacy, messaging, and notifications." canonicalPath="/faq" />
      <h1 className="text-3xl font-bold flex items-center gap-2"><HelpCircle className="h-7 w-7 text-primary" /> Frequently Asked Questions</h1>
      <div className="mt-8 space-y-4">
        {faqs.map((item) => (
          <Card key={item.q}>
            <CardHeader className="pb-2"><CardTitle className="text-base">{item.q}</CardTitle></CardHeader>
            <CardContent className="text-sm text-muted-foreground">{item.a}</CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function AboutPage() {
  return (
    <div className="container max-w-3xl py-12 space-y-4">
      <PageMeta title="About NestDoor" description="About NestDoor – zero-cost smart QR doorbell and visitor communication platform." canonicalPath="/about" />
      <h1 className="text-3xl font-bold">About NestDoor</h1>
      <p className="text-muted-foreground">
        NestDoor was built to solve an everyday problem: missed deliveries, unannounced visitors, and privacy risks from posting personal phone numbers outside homes and small businesses.
      </p>
      <p className="text-muted-foreground">
        By combining standard QR codes, installable web app convenience, real-time messaging, and strict privacy controls, NestDoor turns any smartphone into a smart digital doorbell with zero physical hardware.
      </p>
    </div>
  );
}

export function ContactPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [emailForwarded, setEmailForwarded] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSupabaseConfigured) {
      toast({ title: "Backend not configured", description: "You can email nestmategroup@gmail.com directly.", variant: "warning" });
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`${env.supabaseUrl}/functions/v1/contact-form`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: env.supabaseKey },
        body: JSON.stringify({ name, email, subject, message, turnstileToken }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to send message");
      setEmailForwarded(Boolean(json.emailForwarded));
      setSent(true);
      toast({ title: "Message submitted", variant: "success" });
    } catch (err) {
      toast({ title: "Submission failed", description: err instanceof Error ? err.message : "Error", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container max-w-xl py-12">
      <PageMeta title="Contact Us" description="Contact the NestDoor team at nestmategroup@gmail.com for support, feedback, or privacy requests." canonicalPath="/contact" />
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Mail className="h-5 w-5 text-primary" /> Contact NestDoor</CardTitle>
          <CardDescription>
            Send an inquiry below or email us directly at{" "}
            <a href="mailto:nestmategroup@gmail.com" className="font-medium text-primary underline">
              nestmategroup@gmail.com
            </a>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {sent ? (
            <div className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200 space-y-2">
              <p>
                {emailForwarded
                  ? "Thank you! Your message has been sent to nestmategroup@gmail.com."
                  : "Thank you! Your message has been recorded in our support inbox."}
              </p>
              {!emailForwarded && (
                <p className="text-xs">
                  You can also email{" "}
                  <a
                    href={`mailto:nestmategroup@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`From: ${name} (${email})\n\n${message}`)}`}
                    className="font-medium underline"
                  >
                    nestmategroup@gmail.com
                  </a>{" "}
                  directly from your mail app.
                </p>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="c-name">Name</Label>
                <Input id="c-name" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-email">Email</Label>
                <Input id="c-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-sub">Subject</Label>
                <Input id="c-sub" required minLength={3} value={subject} onChange={(e) => setSubject(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-msg">Message</Label>
                <Textarea id="c-msg" required minLength={10} value={message} onChange={(e) => setMessage(e.target.value)} />
              </div>
              <TurnstileWidget onVerify={setTurnstileToken} />
              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? "Sending..." : "Send Message"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
