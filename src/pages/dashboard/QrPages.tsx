import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Download, ExternalLink, Palette, Plus, Printer, QrCode, RefreshCw, Share2 } from "lucide-react";
import { getSupabaseClient } from "@/services/supabase/client";
import { env } from "@/lib/env";
import { useAuthStore } from "@/stores/authStore";
import { ENTRANCE_TYPES } from "@/constants/limits";
import type { EntranceType, Property, QrCodeRecord } from "@/types/database";
import {
  buildPublicQrUrl,
  generateQrPngDataUrl,
  generateQrSvgString,
  triggerBlobDownload,
  triggerDataUrlDownload,
} from "@/services/qr/qrService";
import { jsPDF } from "jspdf";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/dialog";
import { EmptyState, PageMeta } from "@/components/common/ErrorBoundary";
import { toast } from "@/stores/toastStore";
import { formatRelativeTime } from "@/utils/format";

function QrThumb({ publicId }: { publicId: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    generateQrPngDataUrl(buildPublicQrUrl(publicId), 220).then(setSrc);
  }, [publicId]);
  return src ? <img src={src} alt={`QR code ${publicId}`} className="h-28 w-28 rounded-lg border bg-white p-1" /> : null;
}

export function QrCodesListPage() {
  const { user } = useAuthStore();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [selectedPropId, setSelectedPropId] = useState(searchParams.get("propertyId") || "");
  const [label, setLabel] = useState("");
  const [entranceType, setEntranceType] = useState<EntranceType>("front_door");
  const [welcomeMsg, setWelcomeMsg] = useState("");
  const [creating, setCreating] = useState(false);

  const { data: properties = [] } = useQuery({
    queryKey: ["properties", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase.from("properties").select("*").eq("is_archived", false);
      return (data ?? []) as Property[];
    },
  });

  const activePropId = selectedPropId || properties[0]?.id || "";

  const { data: qrCodes = [], isLoading } = useQuery({
    queryKey: ["qr-codes", activePropId],
    enabled: Boolean(activePropId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from("qr_codes")
        .select("*")
        .eq("property_id", activePropId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as QrCodeRecord[];
    },
  });

  const handleCreateQr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePropId || !label.trim()) return;
    setCreating(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.rpc("generate_public_qr_code", {
        p_property_id: activePropId,
        p_label: label.trim(),
        p_entrance_type: entranceType,
        p_entrance_welcome_message: welcomeMsg.trim() || null,
      });
      if (error) throw error;
      setLabel("");
      setWelcomeMsg("");
      queryClient.invalidateQueries({ queryKey: ["qr-codes", activePropId] });
      toast({ title: "Permanent QR code generated", variant: "success" });
    } catch (err) {
      toast({ title: "Failed to generate QR", description: err instanceof Error ? err.message : "Error", variant: "destructive" });
    } finally {
      setCreating(false);
    }
  };

  const toggleActive = async (qr: QrCodeRecord) => {
    const supabase = getSupabaseClient();
    await supabase.from("qr_codes").update({ is_active: !qr.is_active }).eq("id", qr.id);
    queryClient.invalidateQueries({ queryKey: ["qr-codes", activePropId] });
  };

  const handleRegenerate = async (qr: QrCodeRecord) => {
    if (!window.confirm("WARNING: Regenerating this QR code will immediately stop any previously printed QR poster from working. Continue?")) {
      return;
    }
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc("regenerate_qr_code", { p_qr_id: qr.id });
    if (error) {
      toast({ title: "Regenerate failed", description: error.message, variant: "destructive" });
    } else {
      toast({ title: "QR identifier regenerated", variant: "success" });
      queryClient.invalidateQueries({ queryKey: ["qr-codes", activePropId] });
    }
  };

  return (
    <div className="space-y-6">
      <PageMeta title="QR Codes" noIndex />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Entrance QR Codes</h1>
          <p className="text-sm text-muted-foreground">Generate permanent QR codes for gates, doors, reception desks, and delivery drops.</p>
        </div>
        {properties.length > 0 && (
          <NativeSelect value={activePropId} onChange={(e) => setSelectedPropId(e.target.value)} className="w-60">
            {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </NativeSelect>
        )}
      </div>

      {/* Create QR */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><Plus className="h-4 w-4 text-primary" /> Generate New Entrance QR Code</CardTitle>
          <CardDescription>Only a random public ID is encoded inside the QR URL — never private phone numbers or addresses.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateQr} className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label>Entrance Label</Label>
              <Input required value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Main Gate" className="mt-1" />
            </div>
            <div>
              <Label>Entrance Type</Label>
              <NativeSelect value={entranceType} onChange={(e) => setEntranceType(e.target.value as EntranceType)} className="mt-1">
                {ENTRANCE_TYPES.map((et) => <option key={et.value} value={et.value}>{et.label}</option>)}
              </NativeSelect>
            </div>
            <div>
              <Label>Entrance Welcome Override (Optional)</Label>
              <Input value={welcomeMsg} onChange={(e) => setWelcomeMsg(e.target.value)} placeholder="Custom greeting for this door" className="mt-1" />
            </div>
            <div className="sm:col-span-3 flex justify-end">
              <Button type="submit" disabled={creating || !activePropId}>
                {creating ? "Generating..." : "Generate QR Code"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading QR codes...</p>
      ) : qrCodes.length === 0 ? (
        <EmptyState icon={QrCode} title="No QR codes yet" description="Generate your first entrance QR code above." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {qrCodes.map((qr) => {
            const url = buildPublicQrUrl(qr.public_id);
            return (
              <Card key={qr.id}>
                <CardContent className="flex flex-col gap-4 p-5 sm:flex-row">
                  <div className="flex shrink-0 flex-col items-center gap-2">
                    <QrThumb publicId={qr.public_id} />
                    <Badge variant={qr.is_active ? "success" : "secondary"}>
                      {qr.is_active ? "Active" : "Disabled"}
                    </Badge>
                  </div>
                  <div className="flex-1 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold">{qr.label}</h3>
                        <p className="text-xs text-muted-foreground capitalize">{qr.entrance_type.replace("_", " ")} • {qr.scan_count} scans</p>
                      </div>
                      <Switch checked={qr.is_active} onCheckedChange={() => toggleActive(qr)} aria-label="Toggle QR active" />
                    </div>
                    <p className="break-all rounded bg-muted px-2 py-1 text-[11px]">{url}</p>
                    <p className="text-xs text-muted-foreground">
                      Last scanned: {qr.last_scanned_at ? formatRelativeTime(qr.last_scanned_at) : "Never"}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button asChild size="sm">
                        <Link to={`/dashboard/qr/${qr.id}/poster`}><Palette className="h-3.5 w-3.5" /> Poster Designer</Link>
                      </Button>
                      <Button asChild size="sm" variant="outline">
                        <Link to={`/dashboard/qr/${qr.id}`}>Settings & History</Link>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          navigator.clipboard.writeText(url);
                          toast({ title: "Public link copied", variant: "success" });
                        }}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => handleRegenerate(qr)} title="Regenerate QR ID">
                        <RefreshCw className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function QrDetailPage() {
  const { qrId } = useParams<{ qrId: string }>();
  const queryClient = useQueryClient();
  const [qrPng, setQrPng] = useState("");

  const { data: qr, isLoading, isError, error } = useQuery({
    queryKey: ["qr-code", qrId],
    enabled: Boolean(qrId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error: qErr } = await supabase.from("qr_codes").select("*").eq("id", qrId).maybeSingle();
      if (qErr) throw qErr;
      return (data as QrCodeRecord | null) ?? null;
    },
  });

  const [label, setLabel] = useState("");
  const [welcome, setWelcome] = useState("");
  const [methods, setMethods] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (qr) {
      setLabel(qr.label);
      setWelcome(qr.entrance_welcome_message || "");
      setMethods(qr.enabled_methods || {});
      generateQrPngDataUrl(buildPublicQrUrl(qr.public_id), 512).then(setQrPng);
    }
  }, [qr]);

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading QR details...</p>;
  if (isError || !qr) {
    return (
      <Card className="mx-auto max-w-lg p-6 space-y-3">
        <p className="text-sm text-destructive">
          {(error as { message?: string } | null)?.message || "QR code not found."}
        </p>
        <Button asChild size="sm"><Link to="/dashboard/qr">Back to QR Codes</Link></Button>
      </Card>
    );
  }

  const publicUrl = buildPublicQrUrl(qr.public_id);
  const localTestUrl = `${window.location.origin}/visit/${qr.public_id}`;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from("qr_codes")
      .update({ label, entrance_welcome_message: welcome || null, enabled_methods: methods })
      .eq("id", qr.id);
    if (error) toast({ title: "Save failed", description: error.message, variant: "destructive" });
    else {
      toast({ title: "QR settings updated", variant: "success" });
      queryClient.invalidateQueries({ queryKey: ["qr-code", qrId] });
    }
  };

  const downloadSvg = async () => {
    const svg = await generateQrSvgString(publicUrl);
    triggerBlobDownload(`nestdoor-${qr.public_id}.svg`, new Blob([svg], { type: "image/svg+xml" }));
  };

  const downloadPdf = async () => {
    const png = await generateQrPngDataUrl(publicUrl, 800);
    const pdf = new jsPDF({ unit: "mm", format: "a5" });
    pdf.setFontSize(16);
    pdf.text(qr.label, 74, 25, { align: "center" });
    pdf.addImage(png, "PNG", 24, 38, 100, 100);
    pdf.setFontSize(10);
    pdf.text("Scan to connect via NestDoor", 74, 150, { align: "center" });
    pdf.save(`nestdoor-${qr.public_id}.pdf`);
  };

  const shareLink = async () => {
    if (navigator.share) {
      await navigator.share({ title: `${qr.label} – NestDoor`, url: publicUrl });
    } else {
      navigator.clipboard.writeText(publicUrl);
      toast({ title: "Link copied to clipboard", variant: "success" });
    }
  };

  return (
    <div className="space-y-6">
      <PageMeta title={`QR: ${qr.label}`} noIndex />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{qr.label}</h1>
          <p className="text-xs text-muted-foreground">Public ID: {qr.public_id} • {qr.scan_count} total scans</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild><Link to={`/dashboard/qr/${qr.id}/poster`}><Palette className="h-4 w-4" /> Poster Designer</Link></Button>
          <Button asChild variant="outline"><a href={localTestUrl} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /> Open Portal</a></Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="text-center">
          <CardHeader><CardTitle className="text-base">Scannable QR Export</CardTitle></CardHeader>
          <CardContent className="flex flex-col items-center gap-4">
            {qrPng && <img src={qrPng} alt="Entrance QR" className="h-56 w-56 rounded-xl border bg-white p-2" />}
            <div className="grid w-full grid-cols-2 gap-2">
              <Button size="sm" variant="outline" onClick={() => triggerDataUrlDownload(`nestdoor-${qr.public_id}.png`, qrPng)}>
                <Download className="h-4 w-4" /> PNG
              </Button>
              <Button size="sm" variant="outline" onClick={downloadSvg}>
                <Download className="h-4 w-4" /> SVG
              </Button>
              <Button size="sm" variant="outline" onClick={downloadPdf}>
                <Download className="h-4 w-4" /> PDF
              </Button>
              <Button size="sm" variant="outline" onClick={() => window.print()}>
                <Printer className="h-4 w-4" /> Print
              </Button>
            </div>
            <Button size="sm" variant="secondary" className="w-full" onClick={shareLink}>
              <Share2 className="h-4 w-4" /> Share Public Link
            </Button>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-base">Entrance Configuration</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-1.5">
                <Label>QR Label</Label>
                <Input value={label} onChange={(e) => setLabel(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label>Entrance Welcome Message</Label>
                <Textarea value={welcome} onChange={(e) => setWelcome(e.target.value)} placeholder="Optional entrance-specific greeting..." />
              </div>
              <div className="space-y-2">
                <Label>Enabled Communication Methods for This Entrance</Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {["doorbell", "text", "audio", "video", "voice", "video_message", "photo", "delivery"].map((m) => {
                    const globallyDisabled =
                      (m === "audio" && !env.enableAudioCalls) || (m === "video" && !env.enableVideoCalls);
                    return (
                      <div key={m} className="flex items-center justify-between rounded-lg border p-2.5 text-xs capitalize">
                        <span>
                          {m.replace("_", " ")}
                          {globallyDisabled && <span className="ml-1 normal-case text-muted-foreground">(Disabled)</span>}
                        </span>
                        <Switch
                          disabled={globallyDisabled}
                          checked={!globallyDisabled && methods[m] !== false}
                          onCheckedChange={(val) => setMethods((prev) => ({ ...prev, [m]: val }))}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
              <Button type="submit">Save Entrance Settings</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
