import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";
import { useTranslation } from "react-i18next";
import { getSupabaseClient } from "@/services/supabase/client";
import type { AppLanguage, Property, QrCodeRecord } from "@/types/database";
import type { PosterConfig, PosterOrientation, PosterPaperSize } from "@/types/app";
import { buildPublicQrUrl, exportPosterPdf, renderPosterToCanvas, triggerDataUrlDownload } from "@/services/qr/qrService";
import { SUPPORTED_LANGUAGES } from "@/constants/limits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Switch } from "@/components/ui/dialog";
import { PageMeta } from "@/components/common/ErrorBoundary";

const POSTER_DEFAULTS: Record<AppLanguage, { heading: string; desc: string }> = {
  en: {
    heading: "WELCOME TO OUR HOME",
    desc: "Unable to reach us at the door? Scan the QR code to contact us.",
  },
  ml: {
    heading: "ഞങ്ങളുടെ വീട്ടിലേക്ക് സ്വാഗതം",
    desc: "വാതിൽക്കൽ ഞങ്ങളെ ബന്ധപ്പെടാൻ സാധിച്ചില്ലേ? ബന്ധപ്പെടാൻ QR കോഡ് സ്കാൻ ചെയ്യുക.",
  },
  hi: {
    heading: "हमारे घर में आपका स्वागत है",
    desc: "दरवाज़े पर संपर्क नहीं हो पा रहा है? हमसे संपर्क करने के लिए QR कोड स्कैन करें।",
  },
  ar: {
    heading: "أهلاً بكم في منزلنا",
    desc: "لم تتمكن من الوصول إلينا عند الباب؟ امسح رمز QR للتواصل معنا.",
  },
};

export function PosterDesignerPage() {
  const { qrId } = useParams<{ qrId: string }>();
  const { i18n } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const { data } = useQuery({
    queryKey: ["qr-poster", qrId],
    enabled: Boolean(qrId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data: qr, error } = await supabase.from("qr_codes").select("*").eq("id", qrId).single();
      if (error) throw error;
      const { data: prop } = await supabase.from("properties").select("*").eq("id", qr.property_id).single();
      return { qr: qr as QrCodeRecord, property: prop as Property };
    },
  });

  const initialLang = (i18n.language?.slice(0, 2) as AppLanguage) || "en";
  const [config, setConfig] = useState<PosterConfig>({
    propertyName: "Our Property",
    entranceName: "Main Entrance",
    heading: POSTER_DEFAULTS[initialLang]?.heading || POSTER_DEFAULTS.en.heading,
    description: POSTER_DEFAULTS[initialLang]?.desc || POSTER_DEFAULTS.en.desc,
    instructions: "",
    qrSize: 100,
    backgroundColor: "#ffffff",
    textColor: "#0f172a",
    accentColor: "#0f766e",
    fontStyle: "modern",
    showBorder: true,
    showIcons: true,
    showLogo: false,
    logoDataUrl: null,
    language: initialLang,
    paperSize: "A4",
    orientation: "portrait",
    customWidthMm: 150,
    customHeightMm: 210,
  });

  useEffect(() => {
    if (data) {
      const lang = data.property?.preferred_language || "en";
      setConfig((prev) => ({
        ...prev,
        propertyName: data.property?.name || prev.propertyName,
        entranceName: data.qr.label || prev.entranceName,
        language: lang,
        heading: POSTER_DEFAULTS[lang]?.heading || prev.heading,
        description: POSTER_DEFAULTS[lang]?.desc || prev.description,
      }));
    }
  }, [data]);

  const qrUrl = data ? buildPublicQrUrl(data.qr.public_id) : "https://door.nestmategroup.online/visit/demo";

  useEffect(() => {
    if (canvasRef.current) {
      renderPosterToCanvas(canvasRef.current, config, qrUrl);
    }
  }, [config, qrUrl]);

  const handleLanguageChange = (lang: AppLanguage) => {
    setConfig((prev) => ({
      ...prev,
      language: lang,
      heading: POSTER_DEFAULTS[lang].heading,
      description: POSTER_DEFAULTS[lang].desc,
    }));
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setConfig((prev) => ({ ...prev, showLogo: true, logoDataUrl: String(reader.result) }));
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-6">
      <PageMeta title="QR Poster Designer" noIndex />
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Printable QR Poster Designer</h1>
          <p className="text-sm text-muted-foreground">
            Customize paper size, colors, language (including Malayalam & Arabic RTL), and print or download high-resolution PDF/PNG.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => {
              if (canvasRef.current) {
                triggerDataUrlDownload(`nestdoor-poster-${data?.qr.public_id || "qr"}.png`, canvasRef.current.toDataURL("image/png"));
              }
            }}
          >
            <Download className="h-4 w-4" /> Download PNG
          </Button>
          <Button
            onClick={() => {
              if (canvasRef.current) {
                exportPosterPdf(canvasRef.current, config, `nestdoor-poster-${data?.qr.public_id || "qr"}.pdf`);
              }
            }}
          >
            <Download className="h-4 w-4" /> Download PDF
          </Button>
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="no-print lg:col-span-5">
          <CardHeader><CardTitle className="text-base">Poster Controls</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Language</Label>
                <NativeSelect value={config.language} onChange={(e) => handleLanguageChange(e.target.value as AppLanguage)}>
                  {SUPPORTED_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label} ({l.nativeLabel})</option>)}
                </NativeSelect>
              </div>
              <div className="space-y-1">
                <Label>Paper Size</Label>
                <NativeSelect value={config.paperSize} onChange={(e) => setConfig((p) => ({ ...p, paperSize: e.target.value as PosterPaperSize }))}>
                  {["A4", "A5", "A6", "Letter", "Custom"].map((s) => <option key={s} value={s}>{s}</option>)}
                </NativeSelect>
              </div>
            </div>

            {config.paperSize === "Custom" && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Width (mm)</Label>
                  <Input type="number" min={60} max={500} value={config.customWidthMm} onChange={(e) => setConfig((p) => ({ ...p, customWidthMm: Number(e.target.value) }))} />
                </div>
                <div>
                  <Label>Height (mm)</Label>
                  <Input type="number" min={60} max={500} value={config.customHeightMm} onChange={(e) => setConfig((p) => ({ ...p, customHeightMm: Number(e.target.value) }))} />
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Orientation</Label>
                <NativeSelect value={config.orientation} onChange={(e) => setConfig((p) => ({ ...p, orientation: e.target.value as PosterOrientation }))}>
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </NativeSelect>
              </div>
              <div>
                <Label>Font Style</Label>
                <NativeSelect value={config.fontStyle} onChange={(e) => setConfig((p) => ({ ...p, fontStyle: e.target.value as PosterConfig["fontStyle"] }))}>
                  <option value="modern">Modern Sans</option>
                  <option value="bold">Bold Display</option>
                  <option value="classic">Classic Serif</option>
                </NativeSelect>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Property Name</Label>
                <Input value={config.propertyName} onChange={(e) => setConfig((p) => ({ ...p, propertyName: e.target.value }))} />
              </div>
              <div>
                <Label>Entrance Name</Label>
                <Input value={config.entranceName} onChange={(e) => setConfig((p) => ({ ...p, entranceName: e.target.value }))} />
              </div>
            </div>

            <div>
              <Label>Heading</Label>
              <Input value={config.heading} onChange={(e) => setConfig((p) => ({ ...p, heading: e.target.value }))} />
            </div>
            <div>
              <Label>Description</Label>
              <Textarea value={config.description} onChange={(e) => setConfig((p) => ({ ...p, description: e.target.value }))} />
            </div>
            <div>
              <Label>Optional Public Instructions</Label>
              <Input value={config.instructions} onChange={(e) => setConfig((p) => ({ ...p, instructions: e.target.value }))} placeholder="e.g. Ring once and wait briefly" />
            </div>

            <div>
              <Label>QR Code Scale ({config.qrSize}%)</Label>
              <input type="range" min={70} max={125} value={config.qrSize} onChange={(e) => setConfig((p) => ({ ...p, qrSize: Number(e.target.value) }))} className="w-full" />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>Background</Label>
                <Input type="color" value={config.backgroundColor} onChange={(e) => setConfig((p) => ({ ...p, backgroundColor: e.target.value }))} className="h-10 p-1" />
              </div>
              <div>
                <Label>Text</Label>
                <Input type="color" value={config.textColor} onChange={(e) => setConfig((p) => ({ ...p, textColor: e.target.value }))} className="h-10 p-1" />
              </div>
              <div>
                <Label>Accent</Label>
                <Input type="color" value={config.accentColor} onChange={(e) => setConfig((p) => ({ ...p, accentColor: e.target.value }))} className="h-10 p-1" />
              </div>
            </div>

            <div>
              <Label>Optional Logo</Label>
              <Input type="file" accept="image/*" onChange={handleLogoUpload} className="mt-1" />
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span>Show Border Frame</span>
                <Switch checked={config.showBorder} onCheckedChange={(v) => setConfig((p) => ({ ...p, showBorder: v }))} />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span>Show Communication Capabilities</span>
                <Switch checked={config.showIcons} onCheckedChange={(v) => setConfig((p) => ({ ...p, showIcons: v }))} />
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="flex items-start justify-center rounded-xl border bg-muted/30 p-4 lg:col-span-7">
          <canvas
            ref={canvasRef}
            className="max-h-[82vh] w-auto max-w-full rounded-lg border bg-white shadow-xl"
            aria-label="Printable QR poster preview"
          />
        </div>
      </div>
    </div>
  );
}
