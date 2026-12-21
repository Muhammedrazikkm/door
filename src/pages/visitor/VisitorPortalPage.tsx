import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { AlertTriangle, Building2, QrCode, ShieldCheck } from "lucide-react";
import { getSupabaseClient } from "@/services/supabase/client";
import { env, isSupabaseConfigured, isTurnstileConfigured } from "@/lib/env";
import { visitorEntrySchema } from "@/schemas";
import { COUNTRY_CODES, VISIT_PURPOSES } from "@/constants/limits";
import type { PublicQrResolution } from "@/types/app";
import type { AppLanguage } from "@/types/database";
import { changeAppLanguage } from "@/locales/i18n";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { LanguageSwitcher, ThemeToggle } from "@/components/common/CommonControls";
import { TurnstileWidget } from "@/components/common/TurnstileWidget";
import { PageMeta } from "@/components/common/ErrorBoundary";
import { SetupRequiredNotice } from "@/components/auth/RouteGuards";
import { toast } from "@/stores/toastStore";

type VisitorForm = z.infer<typeof visitorEntrySchema>;

export function VisitorPortalPage() {
  const { publicQrId } = useParams<{ publicQrId: string }>();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [qrInfo, setQrInfo] = useState<PublicQrResolution | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<VisitorForm>({
    resolver: zodResolver(visitorEntrySchema),
    defaultValues: {
      countryCode: "+91",
      purpose: "personal_visit",
    },
  });

  useEffect(() => {
    if (!isSupabaseConfigured || !publicQrId) {
      setLoading(false);
      return;
    }

    const resolveQr = async () => {
      setLoading(true);
      try {
        const res = await fetch(`${env.supabaseUrl}/functions/v1/resolve-public-qr`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: env.supabaseKey,
          },
          body: JSON.stringify({ publicId: publicQrId }),
        });
        if (res.ok) {
          const data = (await res.json()) as PublicQrResolution;
          setQrInfo(data);
          if (data.valid && data.preferred_language) {
            changeAppLanguage(data.preferred_language);
          }
          setLoading(false);
          return;
        }
      } catch {
        // Fallback to direct RPC if Edge Function isn't deployed yet
      }

      try {
        const supabase = getSupabaseClient();
        const { data } = await supabase.rpc("resolve_public_qr", { p_public_id: publicQrId });
        const parsed = data as PublicQrResolution;
        setQrInfo(parsed);
        if (parsed?.valid && parsed.preferred_language) {
          changeAppLanguage(parsed.preferred_language);
        }
      } catch {
        setQrInfo({ valid: false, reason: "network_error" });
      } finally {
        setLoading(false);
      }
    };

    resolveQr();
  }, [publicQrId]);

  if (!isSupabaseConfigured) return <SetupRequiredNotice />;

  const onSubmit = async (values: VisitorForm) => {
    if (!publicQrId || !qrInfo?.valid) return;
    if (isTurnstileConfigured && !turnstileToken) {
      toast({ title: "Please complete the verification check", variant: "warning" });
      return;
    }

    setSubmitting(true);
    try {
      const supabase = getSupabaseClient();

      // Ensure a valid (non-stale) anonymous visitor auth identity
      const ensureVisitorToken = async (forceRefresh = false): Promise<string | undefined> => {
        if (!forceRefresh) {
          const { data: sessData } = await supabase.auth.getSession();
          if (sessData.session?.access_token) {
            const { data: userCheck, error: userCheckErr } = await supabase.auth.getUser();
            if (!userCheckErr && userCheck.user) {
              return sessData.session.access_token;
            }
          }
        }
        await supabase.auth.signOut({ scope: "local" }).catch(() => {});
        const { data: anonData, error: anonErr } = await supabase.auth.signInAnonymously();
        if (anonErr) {
          throw new Error(
            "Anonymous visitor sign-in is required. Enable 'Anonymous Sign-Ins' in Supabase Auth settings."
          );
        }
        return anonData.session?.access_token;
      };

      let accessToken = await ensureVisitorToken(false);

      const lang = (i18n.language?.slice(0, 2) || "en") as AppLanguage;
      let sessionResult: { session_id: string; conversation_id: string } | null = null;

      // Prefer Edge Function for server-side Turnstile & rate-limit enforcement
      if (isTurnstileConfigured && accessToken) {
        const callCreateSession = async (token: string) =>
          fetch(`${env.supabaseUrl}/functions/v1/create-visitor-session`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              apikey: env.supabaseKey,
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              publicId: publicQrId,
              fullName: values.fullName,
              purpose: values.purpose,
              countryCode: values.countryCode || null,
              mobileNumber: values.mobileNumber || null,
              email: values.email || null,
              purposeDescription: values.purposeDescription || null,
              language: lang,
              turnstileToken,
            }),
          });

        let edgeRes = await callCreateSession(accessToken);
        if (edgeRes.status === 401) {
          accessToken = await ensureVisitorToken(true);
          if (accessToken) {
            edgeRes = await callCreateSession(accessToken);
          }
        }
        const edgeJson = await edgeRes.json();
        if (!edgeRes.ok) throw new Error(edgeJson.error || "Could not start visitor session");
        sessionResult = edgeJson;
      } else {
        const { data, error } = await supabase.rpc("create_visitor_session", {
          p_public_id: publicQrId,
          p_full_name: values.fullName,
          p_purpose: values.purpose,
          p_country_code: values.countryCode || null,
          p_mobile_number: values.mobileNumber || null,
          p_email: values.email || null,
          p_purpose_description: values.purposeDescription || null,
          p_language: lang,
          p_turnstile_verified: !isTurnstileConfigured,
        });
        if (error) throw new Error(error.message);
        sessionResult = data as { session_id: string; conversation_id: string };
      }

      if (sessionResult?.session_id) {
        sessionStorage.setItem(`nestdoor_qr_${sessionResult.session_id}`, JSON.stringify(qrInfo));
        navigate(`/session/${sessionResult.session_id}`);
      }
    } catch (err) {
      toast({
        title: "Unable to open doorbell session",
        description: err instanceof Error ? err.message : "Please try again",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-muted/20 pb-10">
      <PageMeta title={qrInfo?.property_display_name || "Visitor Doorbell"} noIndex />

      <header className="border-b bg-background">
        <div className="container flex h-14 items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-primary">
            <QrCode className="h-5 w-5" />
            <span>NestDoor</span>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="container max-w-lg py-6">
        {loading ? (
          <Card className="p-8 text-center text-sm text-muted-foreground">Resolving entrance QR code...</Card>
        ) : !qrInfo || !qrInfo.valid ? (
          <Card className="p-6 text-center space-y-3">
            <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
            <h1 className="text-xl font-bold">Doorbell Unavailable</h1>
            <p className="text-sm text-muted-foreground">
              {qrInfo?.reason === "qr_disabled"
                ? "This entrance QR code has been temporarily disabled by the property owner."
                : qrInfo?.reason === "property_unavailable"
                  ? "This property is currently inactive or archived."
                  : qrInfo?.reason === "rate_limited"
                    ? "Too many scan attempts. Please wait a few minutes and try again."
                    : "This QR code identifier is invalid or no longer active."}
            </p>
          </Card>
        ) : (
          <Card className="shadow-md">
            <CardHeader className="border-b bg-primary/5 pb-4">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="outline" className="gap-1">
                  <Building2 className="h-3 w-3" /> {qrInfo.entrance_label}
                </Badge>
                <span className="text-xs text-muted-foreground">{qrInfo.owner_display_name}</span>
              </div>
              <CardTitle className="pt-2 text-xl">{qrInfo.property_display_name}</CardTitle>
              <CardDescription className="text-foreground/90">{qrInfo.welcome_message}</CardDescription>
              {qrInfo.delivery_instructions && (
                <p className="mt-2 rounded-lg bg-background p-2.5 text-xs text-muted-foreground border">
                  <strong>Delivery Note:</strong> {qrInfo.delivery_instructions}
                </p>
              )}
              {qrInfo.public_contacts && qrInfo.public_contacts.length > 0 && (
                <div className="mt-2 space-y-1 text-xs">
                  {qrInfo.public_contacts.map((c, idx) => (
                    <div key={idx} className="rounded bg-background px-2 py-1 border">
                      {c.contact_name} ({c.relationship}): {c.mobile_number || c.email}
                    </div>
                  ))}
                </div>
              )}
            </CardHeader>

            <CardContent className="pt-5">
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="v-name">{t("visitor.nameLabel")} *</Label>
                  <Input id="v-name" placeholder={t("visitor.namePlaceholder")} {...register("fullName")} />
                  {errors.fullName && <p className="text-xs text-destructive">{errors.fullName.message}</p>}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="v-purpose">{t("visitor.purposeLabel")} *</Label>
                  <NativeSelect id="v-purpose" {...register("purpose")}>
                    {VISIT_PURPOSES.map((vp) => (
                      <option key={vp.value} value={vp.value}>{vp.label}</option>
                    ))}
                  </NativeSelect>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="v-cc">Code</Label>
                    <NativeSelect id="v-cc" {...register("countryCode")}>
                      {COUNTRY_CODES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                    </NativeSelect>
                  </div>
                  <div className="col-span-2 space-y-1.5">
                    <Label htmlFor="v-phone">{t("visitor.phoneLabel")}</Label>
                    <Input
                      id="v-phone"
                      type="tel"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={10}
                      placeholder="Optional (10 digits)"
                      {...register("mobileNumber", {
                        onChange: (e) => {
                          e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
                        },
                      })}
                    />
                    {errors.mobileNumber && <p className="text-xs text-destructive">{errors.mobileNumber.message}</p>}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="v-email">{t("visitor.emailLabel")}</Label>
                  <Input id="v-email" type="email" placeholder="Optional" {...register("email")} />
                  {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="v-notes">{t("visitor.notesLabel")}</Label>
                  <Textarea id="v-notes" placeholder="Parcel ID, company name, or short note..." {...register("purposeDescription")} />
                </div>

                <TurnstileWidget onVerify={setTurnstileToken} />

                <label className="flex items-start gap-2.5 rounded-lg border bg-muted/30 p-3 text-xs">
                  <input type="checkbox" className="mt-0.5 h-4 w-4" {...register("privacyConsent")} />
                  <span>{t("visitor.consentLabel")}</span>
                </label>
                {errors.privacyConsent && <p className="text-xs text-destructive">{errors.privacyConsent.message}</p>}

                <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                  {submitting ? t("common.loading") : t("visitor.startSession")}
                </Button>

                <div className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                  <span>No account registration required.</span>
                </div>
              </form>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
