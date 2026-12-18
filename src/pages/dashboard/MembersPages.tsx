import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, ShieldCheck, Trash2, UserPlus, Users } from "lucide-react";
import { getSupabaseClient } from "@/services/supabase/client";
import { env } from "@/lib/env";
import { useAuthStore } from "@/stores/authStore";
import { MEMBER_RELATIONSHIPS } from "@/constants/limits";
import type { MemberPermissions, MemberRelationship, Property, PropertyMember } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/dialog";
import { PageMeta } from "@/components/common/ErrorBoundary";
import { toast } from "@/stores/toastStore";

const PERM_FIELDS: Array<{ key: keyof Omit<MemberPermissions, "id" | "member_id" | "property_id">; label: string }> = [
  { key: "receive_notifications", label: "Receive visitor notifications" },
  { key: "answer_audio_calls", label: "Answer audio calls" },
  { key: "answer_video_calls", label: "Answer video calls" },
  { key: "send_text_replies", label: "Send text replies" },
  { key: "view_visitor_history", label: "View visitor history" },
  { key: "view_recorded_media", label: "View recorded media" },
  { key: "manage_deliveries", label: "Manage delivery requests" },
  { key: "manage_qr_codes", label: "Manage QR codes" },
  { key: "manage_property_settings", label: "Manage property settings" },
  { key: "invite_members", label: "Invite other members" },
  { key: "export_reports", label: "Export reports" },
];

export function MembersPage() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [selectedPropId, setSelectedPropId] = useState<string>("");
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [relationship, setRelationship] = useState<MemberRelationship>("spouse");
  const [generatedLink, setGeneratedLink] = useState<string | null>(null);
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

  const { data: members = [] } = useQuery({
    queryKey: ["property-members", activePropId],
    enabled: Boolean(activePropId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from("property_members")
        .select("*, member_permissions(*)")
        .eq("property_id", activePropId)
        .order("is_owner", { ascending: false });
      if (error) throw error;
      return data as PropertyMember[];
    },
  });

  const { data: invitations = [] } = useQuery({
    queryKey: ["member-invitations", activePropId],
    enabled: Boolean(activePropId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data } = await supabase
        .from("member_invitations")
        .select("*")
        .eq("property_id", activePropId)
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePropId || !inviteName.trim()) return;
    setCreating(true);
    try {
      const supabase = getSupabaseClient();
      const { data: sessionData } = await supabase.auth.getSession();
      const permissionsPayload = {
        receive_notifications: true,
        answer_audio_calls: true,
        answer_video_calls: true,
        send_text_replies: true,
        view_visitor_history: true,
        view_recorded_media: true,
        manage_deliveries: true,
      };

      let token = "";
      let emailSent = false;

      if (sessionData.session?.access_token) {
        const edgeRes = await fetch(`${env.supabaseUrl}/functions/v1/create-member-invitation`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: env.supabaseKey,
            Authorization: `Bearer ${sessionData.session.access_token}`,
          },
          body: JSON.stringify({
            propertyId: activePropId,
            inviteeName: inviteName.trim(),
            inviteeEmail: inviteEmail.trim() || null,
            relationship,
            permissions: permissionsPayload,
            appOrigin: window.location.origin,
          }),
        });
        const edgeJson = await edgeRes.json();
        if (!edgeRes.ok) throw new Error(edgeJson.error || "Invite failed");
        token = edgeJson.token;
        emailSent = Boolean(edgeJson.emailSent);
      } else {
        const { data, error } = await supabase.rpc("create_member_invitation", {
          p_property_id: activePropId,
          p_invitee_name: inviteName.trim(),
          p_invitee_email: inviteEmail.trim() || null,
          p_relationship: relationship,
          p_permissions: permissionsPayload,
        });
        if (error) throw error;
        token = (data as { token: string }).token;
      }

      const link = `${window.location.origin}/invite/${token}`;
      setGeneratedLink(link);
      setInviteName("");
      setInviteEmail("");
      queryClient.invalidateQueries({ queryKey: ["member-invitations", activePropId] });
      toast({
        title: emailSent ? "Invitation created & emailed via Nodemailer" : "Invitation link created",
        variant: "success",
      });
    } catch (err) {
      toast({ title: "Invite failed", description: err instanceof Error ? err.message : "Error", variant: "destructive" });
    } finally {
      setCreating(false);
    }
  };

  const togglePerm = async (member: PropertyMember, key: string, currentVal: boolean) => {
    if (member.is_owner || !member.member_permissions) return;
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from("member_permissions")
      .update({ [key]: !currentVal })
      .eq("id", member.member_permissions.id);
    if (error) {
      toast({ title: "Permission update failed", description: error.message, variant: "destructive" });
    } else {
      queryClient.invalidateQueries({ queryKey: ["property-members", activePropId] });
    }
  };

  const revokeInvite = async (invId: string) => {
    const supabase = getSupabaseClient();
    await supabase.from("member_invitations").update({ status: "revoked" }).eq("id", invId);
    queryClient.invalidateQueries({ queryKey: ["member-invitations", activePropId] });
  };

  const removeMember = async (memberId: string) => {
    if (!window.confirm("Remove this member from the property?")) return;
    const supabase = getSupabaseClient();
    await supabase.from("property_members").delete().eq("id", memberId);
    queryClient.invalidateQueries({ queryKey: ["property-members", activePropId] });
  };

  return (
    <div className="space-y-6">
      <PageMeta title="Family & Members" noIndex />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Users className="h-6 w-6 text-primary" /> Family & Property Members</h1>
          <p className="text-sm text-muted-foreground">Invite family members, caretakers, or receptionists with custom permissions.</p>
        </div>
        {properties.length > 0 && (
          <NativeSelect value={activePropId} onChange={(e) => setSelectedPropId(e.target.value)} className="w-60">
            {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </NativeSelect>
        )}
      </div>

      {/* Invite Form */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><UserPlus className="h-4 w-4 text-primary" /> Create Expiring Invitation Link</CardTitle>
          <CardDescription>Share the generated link via WhatsApp, SMS, or email — zero paid messaging required.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleCreateInvite} className="grid gap-3 sm:grid-cols-4">
            <div>
              <Label>Member Name</Label>
              <Input required value={inviteName} onChange={(e) => setInviteName(e.target.value)} placeholder="e.g. Sarah" className="mt-1" />
            </div>
            <div>
              <Label>Relationship</Label>
              <NativeSelect value={relationship} onChange={(e) => setRelationship(e.target.value as MemberRelationship)} className="mt-1">
                {MEMBER_RELATIONSHIPS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </NativeSelect>
            </div>
            <div>
              <Label>Email (Optional)</Label>
              <Input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="sarah@example.com" className="mt-1" />
            </div>
            <div className="flex items-end">
              <Button type="submit" className="w-full" disabled={creating || !activePropId}>
                {creating ? "Generating..." : "Generate Invite Link"}
              </Button>
            </div>
          </form>

          {generatedLink && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-50 p-3 text-xs dark:bg-emerald-950/30">
              <code className="break-all">{generatedLink}</code>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  navigator.clipboard.writeText(generatedLink);
                  toast({ title: "Invitation link copied", variant: "success" });
                }}
              >
                <Copy className="h-3.5 w-3.5" /> Copy
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Member List + Permissions */}
      <div className="space-y-4">
        {members.map((m) => (
          <Card key={m.id}>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    {m.display_name}
                    <Badge variant={m.is_owner ? "default" : "secondary"} className="capitalize">
                      {m.is_owner ? "Owner" : m.relationship}
                    </Badge>
                  </CardTitle>
                </div>
                {!m.is_owner && (
                  <Button variant="ghost" size="sm" className="text-destructive" onClick={() => removeMember(m.id)}>
                    <Trash2 className="h-4 w-4" /> Remove
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              {m.is_owner ? (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <ShieldCheck className="h-4 w-4 text-primary" /> Property Owner retains full permissions.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {PERM_FIELDS.map((pf) => {
                    const val = Boolean(m.member_permissions?.[pf.key]);
                    return (
                      <div key={pf.key} className="flex items-center justify-between rounded-lg border p-2.5 text-xs">
                        <span>{pf.label}</span>
                        <Switch checked={val} onCheckedChange={() => togglePerm(m, pf.key, val)} />
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Invitations History */}
      <Card>
        <CardHeader><CardTitle className="text-base">Recent Invitations</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {invitations.length === 0 ? (
            <p className="text-sm text-muted-foreground">No invitations created for this property.</p>
          ) : (
            invitations.map((inv: { id: string; invitee_name: string; relationship: string; status: string; expires_at: string }) => (
              <div key={inv.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                <div>
                  <p className="font-medium">{inv.invitee_name} ({inv.relationship})</p>
                  <p className="text-xs text-muted-foreground">Expires: {new Date(inv.expires_at).toLocaleDateString()}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={inv.status === "accepted" ? "success" : inv.status === "pending" ? "warning" : "secondary"}>
                    {inv.status}
                  </Badge>
                  {inv.status === "pending" && (
                    <Button size="sm" variant="ghost" onClick={() => revokeInvite(inv.id)}>Revoke</Button>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
