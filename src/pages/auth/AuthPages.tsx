import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslation } from "react-i18next";
import { CheckCircle2, KeyRound, Mail, QrCode, ShieldCheck, XCircle } from "lucide-react";
import { z } from "zod";
import { loginSchema, registerSchema } from "@/schemas";
import { getSupabaseClient } from "@/services/supabase/client";
import { env, isSupabaseConfigured } from "@/lib/env";
import { useAuthStore } from "@/stores/authStore";
import { COUNTRY_CODES, SUPPORTED_LANGUAGES } from "@/constants/limits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { toast } from "@/stores/toastStore";
import { PageMeta } from "@/components/common/ErrorBoundary";
import { SetupRequiredNotice } from "@/components/auth/RouteGuards";

type LoginForm = z.infer<typeof loginSchema>;
type RegisterForm = z.infer<typeof registerSchema>;

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string })?.from || "/dashboard";
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  if (!isSupabaseConfigured) return <SetupRequiredNotice />;

  const onSubmit = async (values: LoginForm) => {
    setSubmitting(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });
      if (error) throw error;
      toast({ title: "Signed in successfully", variant: "success" });
      navigate(from, { replace: true });
    } catch (err) {
      toast({
        title: "Login failed",
        description: err instanceof Error ? err.message : "Invalid email or password",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container flex min-h-[80vh] items-center justify-center py-10">
      <PageMeta title={t("auth.loginTitle")} noIndex />
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <QrCode className="h-6 w-6" />
          </div>
          <CardTitle>{t("auth.loginTitle")}</CardTitle>
          <CardDescription>{t("auth.loginSubtitle")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="login-email">{t("auth.email")}</Label>
              <Input id="login-email" type="email" autoComplete="email" {...register("email")} />
              {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="login-password">{t("auth.password")}</Label>
                <Link to="/forgot-password" className="text-xs text-primary hover:underline">
                  {t("auth.forgotPassword")}
                </Link>
              </div>
              <Input id="login-password" type="password" autoComplete="current-password" {...register("password")} />
              {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
            </div>
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? t("common.loading") : t("nav.login")}
            </Button>
          </form>
        </CardContent>
        <CardFooter className="justify-center text-sm text-muted-foreground">
          <span>
            New to NestDoor?{" "}
            <Link to="/register" className="font-medium text-primary hover:underline">
              {t("nav.register")}
            </Link>
          </span>
        </CardFooter>
      </Card>
    </div>
  );
}

export function RegisterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      countryCode: "+91",
      preferredLanguage: "en",
    },
  });

  if (!isSupabaseConfigured) return <SetupRequiredNotice />;

  const onSubmit = async (values: RegisterForm) => {
    setSubmitting(true);
    try {
      let handledByNodemailer = false;
      try {
        const res = await fetch(`${env.supabaseUrl}/functions/v1/auth-email`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: env.supabaseKey,
          },
          body: JSON.stringify({
            action: "signup",
            email: values.email,
            password: values.password,
            fullName: values.fullName,
            countryCode: values.countryCode,
            mobileNumber: values.mobileNumber,
            preferredLanguage: values.preferredLanguage,
            redirectTo: `${window.location.origin}/verify-email`,
          }),
        });
        if (res.ok) {
          handledByNodemailer = true;
        } else if (res.status !== 404 && res.status !== 503) {
          const json = await res.json().catch(() => ({}));
          throw new Error((json as { error?: string }).error || "Could not register account");
        }
      } catch (edgeErr) {
        // Only fall back when the Edge Function is unreachable/not deployed yet
        if (!(edgeErr instanceof TypeError)) {
          throw edgeErr;
        }
      }

      if (handledByNodemailer) {
        toast({
          title: "Verification email sent",
          description: "Check your inbox to verify your email address before logging in.",
          variant: "success",
        });
        navigate("/verify-email", { state: { email: values.email } });
        return;
      }

      // Fallback to Supabase Auth signup while auth-email Edge Function is not yet deployed
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.auth.signUp({
        email: values.email,
        password: values.password,
        options: {
          emailRedirectTo: `${window.location.origin}/verify-email`,
          data: {
            full_name: values.fullName,
            country_code: values.countryCode,
            mobile_number: values.mobileNumber,
            preferred_language: values.preferredLanguage,
          },
        },
      });
      if (error) throw error;

      if (data.user && data.session) {
        try {
          await supabase.from("consent_records").insert({
            user_id: data.user.id,
            consent_type: "terms_privacy",
            accepted: true,
          });
        } catch {
          // Non-blocking if migrations are not yet applied
        }
        toast({ title: "Account created!", variant: "success" });
        navigate("/dashboard");
      } else {
        toast({
          title: "Verification email sent",
          description: "Check your inbox to verify your email address before logging in.",
          variant: "success",
        });
        navigate("/verify-email", { state: { email: values.email } });
      }
    } catch (err) {
      toast({
        title: "Registration failed",
        description: err instanceof Error ? err.message : "Could not register account",
        variant: "destructive",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container flex min-h-[80vh] items-center justify-center py-10">
      <PageMeta title={t("auth.registerTitle")} noIndex />
      <Card className="w-full max-w-lg">
        <CardHeader className="text-center">
          <CardTitle>{t("auth.registerTitle")}</CardTitle>
          <CardDescription>{t("auth.registerSubtitle")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="reg-name">{t("auth.fullName")}</Label>
              <Input id="reg-name" {...register("fullName")} />
              {errors.fullName && <p className="text-xs text-destructive">{errors.fullName.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="reg-email">{t("auth.email")}</Label>
              <Input id="reg-email" type="email" {...register("email")} />
              {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="reg-cc">{t("auth.countryCode")}</Label>
                <NativeSelect id="reg-cc" {...register("countryCode")}>
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="reg-phone">{t("auth.mobileNumber")}</Label>
                <Input
                  id="reg-phone"
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={10}
                  placeholder="9876543210"
                  {...register("mobileNumber", {
                    onChange: (e) => {
                      e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
                    },
                  })}
                />
                {errors.mobileNumber && <p className="text-xs text-destructive">{errors.mobileNumber.message}</p>}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">{t("auth.mobileNote")}</p>

            <div className="space-y-1.5">
              <Label htmlFor="reg-lang">{t("auth.preferredLanguage")}</Label>
              <NativeSelect id="reg-lang" {...register("preferredLanguage")}>
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label} ({l.nativeLabel})
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="reg-pw">{t("auth.password")}</Label>
                <Input id="reg-pw" type="password" {...register("password")} />
                {errors.password && <p className="text-xs text-destructive">{errors.password.message}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="reg-pw2">{t("auth.confirmPassword")}</Label>
                <Input id="reg-pw2" type="password" {...register("confirmPassword")} />
                {errors.confirmPassword && <p className="text-xs text-destructive">{errors.confirmPassword.message}</p>}
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs">
              <input type="checkbox" className="mt-1 h-4 w-4 rounded border-input" {...register("acceptTerms")} />
              <span>
                {t("auth.acceptTerms")} (
                <Link to="/terms" className="text-primary underline">Terms</Link> &{" "}
                <Link to="/privacy" className="text-primary underline">Privacy</Link>)
              </span>
            </label>
            {errors.acceptTerms && <p className="text-xs text-destructive">{errors.acceptTerms.message}</p>}

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? t("common.loading") : t("nav.register")}
            </Button>
          </form>
        </CardContent>
        <CardFooter className="justify-center text-sm text-muted-foreground">
          <span>
            Already registered?{" "}
            <Link to="/login" className="font-medium text-primary hover:underline">
              {t("nav.login")}
            </Link>
          </span>
        </CardFooter>
      </Card>
    </div>
  );
}

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  if (!isSupabaseConfigured) return <SetupRequiredNotice />;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      let handledByNodemailer = false;
      try {
        const res = await fetch(`${env.supabaseUrl}/functions/v1/auth-email`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: env.supabaseKey,
          },
          body: JSON.stringify({
            action: "recovery",
            email,
            redirectTo: `${window.location.origin}/reset-password`,
          }),
        });
        if (res.ok) {
          handledByNodemailer = true;
        } else if (res.status !== 404 && res.status !== 503) {
          const json = await res.json().catch(() => ({}));
          throw new Error((json as { error?: string }).error || "Could not send reset email");
        }
      } catch (edgeErr) {
        if (!(edgeErr instanceof TypeError)) {
          throw edgeErr;
        }
      }

      if (!handledByNodemailer) {
        const supabase = getSupabaseClient();
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
      }

      setSent(true);
      toast({ title: "Password reset email sent", variant: "success" });
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Could not send reset email",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container flex min-h-[70vh] items-center justify-center py-10">
      <PageMeta title={t("auth.forgotPassword")} noIndex />
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-primary" />
            {t("auth.forgotPassword")}
          </CardTitle>
          <CardDescription>Enter your registered email to receive a password reset link.</CardDescription>
        </CardHeader>
        <CardContent>
          {sent ? (
            <p className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
              If an account exists for <strong>{email}</strong>, a reset link has been sent.
            </p>
          ) : (
            <form onSubmit={onSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="fp-email">{t("auth.email")}</Label>
                <Input id="fp-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? t("common.loading") : "Send Reset Link"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);

  if (!isSupabaseConfigured) return <SetupRequiredNotice />;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8 || password !== confirm) {
      toast({ title: "Passwords must match and be at least 8 characters", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      toast({ title: "Password updated", variant: "success" });
      navigate("/dashboard");
    } catch (err) {
      toast({
        title: "Reset failed",
        description: err instanceof Error ? err.message : "Could not update password",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container flex min-h-[70vh] items-center justify-center py-10">
      <PageMeta title={t("auth.resetPassword")} noIndex />
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{t("auth.resetPassword")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="rp-pw">New Password</Label>
              <Input id="rp-pw" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rp-pw2">Confirm New Password</Label>
              <Input id="rp-pw2" type="password" required minLength={8} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? t("common.loading") : t("auth.resetPassword")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export function VerifyEmailPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const { user, profile } = useAuthStore();
  const email = (location.state as { email?: string })?.email;
  const [verifyState, setVerifyState] = useState<"pending" | "verifying" | "verified" | "error">("pending");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const searchParams = new URLSearchParams(location.search);
    const errDesc = hashParams.get("error_description") || searchParams.get("error_description");
    if (errDesc) {
      setVerifyState("error");
      setErrorMsg(errDesc);
      return;
    }

    const tokenHash = searchParams.get("token_hash");
    const type = searchParams.get("type") as "signup" | "email" | null;
    if (tokenHash && type) {
      setVerifyState("verifying");
      const supabase = getSupabaseClient();
      supabase.auth
        .verifyOtp({ token_hash: tokenHash, type })
        .then(({ error }) => {
          if (error) {
            setVerifyState("error");
            setErrorMsg(error.message);
          } else {
            setVerifyState("verified");
          }
        });
      return;
    }

    if (hashParams.get("access_token") || searchParams.get("code") || (user && !profile?.is_anonymous)) {
      setVerifyState("verified");
    }
  }, [location.search, profile?.is_anonymous, user]);

  return (
    <div className="container flex min-h-[70vh] items-center justify-center py-10">
      <PageMeta title={t("auth.verifyEmail")} noIndex />
      <Card className="w-full max-w-md text-center">
        <CardHeader>
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            {verifyState === "verified" ? (
              <CheckCircle2 className="h-6 w-6 text-emerald-600" />
            ) : verifyState === "error" ? (
              <XCircle className="h-6 w-6 text-destructive" />
            ) : (
              <Mail className="h-6 w-6" />
            )}
          </div>
          <CardTitle>
            {verifyState === "verified"
              ? "Email Verified!"
              : verifyState === "verifying"
                ? "Verifying Your Email..."
                : verifyState === "error"
                  ? "Verification Link Issue"
                  : t("auth.verifyEmail")}
          </CardTitle>
          <CardDescription>
            {verifyState === "verified"
              ? "Your email address is confirmed and your NestDoor homeowner account is active."
              : verifyState === "error"
                ? errorMsg || "This verification link is invalid or has expired."
                : email
                  ? `We sent a verification link to ${email}. Open the link to activate your homeowner account.`
                  : "Check your email inbox and click the verification link to complete sign up."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <span>Email verification protects property ownership.</span>
          </div>
          {verifyState === "verified" ? (
            <Button asChild className="w-full">
              <Link to="/dashboard">Go to Dashboard</Link>
            </Button>
          ) : (
            <Button asChild className="w-full">
              <Link to="/login">Proceed to Login</Link>
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
