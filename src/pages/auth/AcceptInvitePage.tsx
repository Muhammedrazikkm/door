import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CheckCircle2, UserPlus, XCircle } from "lucide-react";
import { getSupabaseClient } from "@/services/supabase/client";
import { isSupabaseConfigured } from "@/lib/env";
import { useAuthStore } from "@/stores/authStore";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/stores/toastStore";
import { PageMeta } from "@/components/common/ErrorBoundary";
import { SetupRequiredNotice } from "@/components/auth/RouteGuards";

interface InviteValidation {
  valid: boolean;
  reason?: string;
  property_name?: string;
  invitee_name?: string;
  relationship?: string;
}

export function AcceptInvitePage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { user, profile } = useAuthStore();
  const [status, setStatus] = useState<"loading" | "valid" | "invalid" | "accepted">("loading");
  const [info, setInfo] = useState<InviteValidation | null>(null);
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured || !token) return;
    const validate = async () => {
      try {
        const supabase = getSupabaseClient();
        const { data, error } = await supabase.rpc("validate_member_invitation", { p_raw_token: token });
        if (error) throw error;
        const parsed = data as InviteValidation;
        setInfo(parsed);
        setStatus(parsed.valid ? "valid" : "invalid");
      } catch {
        setStatus("invalid");
      }
    };
    validate();
  }, [token]);

  if (!isSupabaseConfigured) return <SetupRequiredNotice />;

  const handleAccept = async () => {
    if (!token) return;
    setAccepting(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.rpc("accept_member_invitation", { p_raw_token: token });
      if (error) throw error;
      setStatus("accepted");
      toast({ title: "Invitation accepted!", variant: "success" });
    } catch (err) {
      toast({
        title: "Could not accept invitation",
        description: err instanceof Error ? err.message : "Error",
        variant: "destructive",
      });
    } finally {
      setAccepting(false);
    }
  };

  return (
    <div className="container flex min-h-[75vh] items-center justify-center py-10">
      <PageMeta title="Property Invitation" noIndex />
      <Card className="w-full max-w-md text-center">
        <CardHeader>
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            {status === "invalid" ? (
              <XCircle className="h-6 w-6 text-destructive" />
            ) : status === "accepted" ? (
              <CheckCircle2 className="h-6 w-6 text-emerald-600" />
            ) : (
              <UserPlus className="h-6 w-6" />
            )}
          </div>
          <CardTitle>
            {status === "loading"
              ? "Checking Invitation..."
              : status === "invalid"
                ? "Invitation Unavailable"
                : status === "accepted"
                  ? "Welcome to the Property"
                  : `Join ${info?.property_name || "Property"}`}
          </CardTitle>
          <CardDescription>
            {status === "invalid"
              ? `This invitation link is ${info?.reason || "invalid or expired"}.`
              : status === "accepted"
                ? "You now have member access according to your assigned permissions."
                : info?.invitee_name
                  ? `Invited as ${info.relationship} (${info.invitee_name}).`
                  : "Verify and accept this family/team invitation."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {status === "valid" && (!user || profile?.is_anonymous) && (
            <>
              <p className="text-sm text-muted-foreground">
                Please sign in or register an account first, then accept the invitation.
              </p>
              <div className="flex gap-2">
                <Button asChild variant="outline" className="flex-1">
                  <Link to="/login" state={{ from: `/invite/${token}` }}>Login</Link>
                </Button>
                <Button asChild className="flex-1">
                  <Link to="/register">Register</Link>
                </Button>
              </div>
            </>
          )}

          {status === "valid" && user && !profile?.is_anonymous && (
            <Button className="w-full" onClick={handleAccept} disabled={accepting}>
              {accepting ? "Joining..." : "Accept Invitation"}
            </Button>
          )}

          {status === "accepted" && (
            <Button className="w-full" onClick={() => navigate("/dashboard")}>
              Go to Dashboard
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
