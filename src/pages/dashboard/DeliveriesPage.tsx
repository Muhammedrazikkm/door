import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Package } from "lucide-react";
import { getSupabaseClient } from "@/services/supabase/client";
import { useAuthStore } from "@/stores/authStore";
import type { DeliveryRequest, DeliveryStatus } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageMeta } from "@/components/common/ErrorBoundary";
import { toast } from "@/stores/toastStore";
import { formatRelativeTime } from "@/utils/format";

const PRESET_INSTRUCTIONS = [
  "Please leave the parcel at the front porch.",
  "Please wait 2 minutes, someone is coming to collect it.",
  "Please return later.",
];

export function DeliveriesPage() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const [customNote, setCustomNote] = useState<Record<string, string>>({});

  const { data: deliveries = [], isLoading } = useQuery({
    queryKey: ["deliveries", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from("delivery_requests")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data as DeliveryRequest[];
    },
  });

  const updateDelivery = async (id: string, status: DeliveryStatus, instruction?: string) => {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc("update_delivery_status", {
      p_delivery_id: id,
      p_status: status,
      p_instruction: instruction ?? null,
    });
    if (error) {
      toast({ title: "Failed to update delivery", description: error.message, variant: "destructive" });
    } else {
      toast({ title: `Delivery marked ${status.replace(/_/g, " ")}`, variant: "success" });
      queryClient.invalidateQueries({ queryKey: ["deliveries"] });
    }
  };

  return (
    <div className="space-y-6">
      <PageMeta title="Deliveries" noIndex />
      <div>
        <h1 className="text-2xl font-bold">Delivery Requests</h1>
        <p className="text-sm text-muted-foreground">
          Manage parcel, food, and courier drop-offs. Visitor delivery declarations are self-reported until confirmed by a resident.
        </p>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading deliveries...</p>
      ) : deliveries.length === 0 ? (
        <EmptyState icon={Package} title="No deliveries yet" description="Delivery notifications submitted through your QR portals appear here." />
      ) : (
        <div className="space-y-4">
          {deliveries.map((d) => (
            <Card key={d.id}>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base capitalize">
                      {d.delivery_type} Delivery – {d.visitor_name}
                    </CardTitle>
                    <CardDescription>
                      {d.delivery_company ? `${d.delivery_company} • ` : ""}
                      {d.tracking_reference ? `Ref: ${d.tracking_reference} • ` : ""}
                      {formatRelativeTime(d.created_at)}
                    </CardDescription>
                  </div>
                  <Badge variant={d.status === "confirmed_by_homeowner" ? "success" : d.status === "rejected" ? "destructive" : "warning"}>
                    {d.status.replace(/_/g, " ")}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {d.description && <p className="text-sm">{d.description}</p>}
                {d.homeowner_instruction && (
                  <p className="rounded bg-primary/5 p-2 text-xs text-primary">Sent instruction: {d.homeowner_instruction}</p>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {PRESET_INSTRUCTIONS.map((inst) => (
                    <Button
                      key={inst}
                      size="sm"
                      variant="outline"
                      onClick={() => updateDelivery(d.id, "instructions_sent", inst)}
                    >
                      {inst}
                    </Button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Input
                    placeholder="Custom delivery instruction..."
                    value={customNote[d.id] || ""}
                    onChange={(e) => setCustomNote((p) => ({ ...p, [d.id]: e.target.value }))}
                    className="flex-1 min-w-[200px]"
                  />
                  <Button size="sm" variant="secondary" onClick={() => updateDelivery(d.id, "instructions_sent", customNote[d.id])}>
                    Send Instruction
                  </Button>
                  <Button size="sm" onClick={() => updateDelivery(d.id, "confirmed_by_homeowner")}>
                    Confirm Received
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => updateDelivery(d.id, "rejected")}>
                    Reject
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
