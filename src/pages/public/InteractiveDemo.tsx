import { useState } from "react";
import { BellRing, CheckCircle2, MessageSquare, Package, Phone, QrCode, Send, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

export function InteractiveDemo() {
  const [step, setStep] = useState<"scan" | "portal">("scan");
  const [visitorName, setVisitorName] = useState("Alex Morgan");
  const [purpose, setPurpose] = useState("Parcel delivery");
  const [ringState, setRingState] = useState<"idle" | "ringing" | "acknowledged">("idle");
  const [demoMessages, setDemoMessages] = useState<Array<{ sender: "visitor" | "owner"; text: string }>>([
    { sender: "owner", text: "Welcome! Ring the doorbell or send a quick message." },
  ]);
  const [draft, setDraft] = useState("");

  const handleRing = () => {
    setRingState("ringing");
    setTimeout(() => {
      setRingState("acknowledged");
      setDemoMessages((prev) => [
        ...prev,
        { sender: "owner", text: `Hi ${visitorName || "Visitor"}, we received your doorbell ring! Please leave the parcel at the porch.` },
      ]);
    }, 1100);
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    const text = draft.trim();
    setDraft("");
    setDemoMessages((prev) => [...prev, { sender: "visitor", text }]);
  };

  return (
    <div className="rounded-2xl border bg-card p-5 shadow-lg">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <div className="flex items-center gap-2">
          <Badge variant="warning">Interactive Product Demo</Badge>
          <span className="text-xs text-muted-foreground">Local UI preview only — no data is transmitted</span>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant={step === "scan" ? "default" : "outline"} onClick={() => setStep("scan")}>
            1. Printed QR Poster
          </Button>
          <Button size="sm" variant={step === "portal" ? "default" : "outline"} onClick={() => setStep("portal")}>
            2. Visitor Mobile View
          </Button>
        </div>
      </div>

      {step === "scan" ? (
        <div className="grid items-center gap-6 md:grid-cols-2">
          <div className="mx-auto flex w-full max-w-xs flex-col items-center rounded-xl border-2 border-primary/40 bg-background p-6 text-center shadow-sm">
            <p className="text-xs font-bold tracking-wider text-primary">WELCOME TO OUR HOME</p>
            <p className="mt-1 text-xs text-muted-foreground">Unable to reach us at the door? Scan the QR code to contact us.</p>
            <div className="my-4 flex h-32 w-32 items-center justify-center rounded-xl border bg-muted/40">
              <QrCode className="h-24 w-24 text-foreground" />
            </div>
            <p className="text-[11px] font-medium text-muted-foreground">
              Ring Doorbell | Text | Audio | Video • Powered by NestDoor
            </p>
          </div>
          <div className="space-y-3">
            <h3 className="text-lg font-semibold">How a visitor interacts</h3>
            <p className="text-sm text-muted-foreground">
              When someone arrives at your gate or door, they scan your NestDoor poster with their standard phone camera. No app download or visitor account is needed.
            </p>
            <Button onClick={() => setStep("portal")}>Open Simulated Visitor Screen</Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-3 rounded-xl border bg-background p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground">Main Gate • Demo Residence</p>
                <h4 className="font-semibold">Greenwood Villa</h4>
              </div>
              <Badge variant={ringState === "acknowledged" ? "success" : "secondary"}>
                {ringState === "idle" ? "Ready" : ringState === "ringing" ? "Ringing..." : "Acknowledged"}
              </Badge>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium">Visitor Name</label>
                <Input value={visitorName} onChange={(e) => setVisitorName(e.target.value)} className="mt-1 h-9" />
              </div>
              <div>
                <label className="text-xs font-medium">Purpose</label>
                <Input value={purpose} onChange={(e) => setPurpose(e.target.value)} className="mt-1 h-9" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Button onClick={handleRing} disabled={ringState === "ringing"}>
                <BellRing className="h-4 w-4" />
                {ringState === "ringing" ? "Ringing..." : "Ring Doorbell"}
              </Button>
              <Button variant="outline" onClick={() => setDemoMessages((p) => [...p, { sender: "visitor", text: `Delivery request: ${purpose}` }])}>
                <Package className="h-4 w-4" />
                Delivery Note
              </Button>
              <Button variant="secondary" disabled>
                <Phone className="h-4 w-4" />
                Audio Call (Live in Portal)
              </Button>
              <Button variant="secondary" disabled>
                <Video className="h-4 w-4" />
                Video Call (Live in Portal)
              </Button>
            </div>
          </div>

          <div className="flex flex-col rounded-xl border bg-background p-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <MessageSquare className="h-4 w-4 text-primary" />
              <span>Demo Two-Way Chat Preview</span>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto py-2 max-h-48">
              {demoMessages.map((m, idx) => (
                <div
                  key={idx}
                  className={`max-w-[85%] rounded-lg px-3 py-2 text-xs ${
                    m.sender === "visitor"
                      ? "ml-auto bg-primary text-primary-foreground"
                      : "bg-muted text-foreground"
                  }`}
                >
                  {m.text}
                </div>
              ))}
            </div>
            {ringState === "acknowledged" && (
              <div className="mb-2 flex items-center gap-1.5 text-xs text-emerald-600">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Homeowner acknowledged your doorbell ring</span>
              </div>
            )}
            <form onSubmit={handleSend} className="mt-2 flex gap-2">
              <Input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Type a demo message..."
                className="h-9"
              />
              <Button type="submit" size="sm">
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
