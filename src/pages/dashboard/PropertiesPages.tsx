import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { Building2, Edit, Plus, QrCode, Trash2, UserPlus } from "lucide-react";
import { getSupabaseClient } from "@/services/supabase/client";
import { useAuthStore } from "@/stores/authStore";
import { propertySchema } from "@/schemas";
import { COMMON_TIMEZONES, COUNTRY_CODES, PROPERTY_TYPES, SUPPORTED_LANGUAGES } from "@/constants/limits";
import type { Property, PropertyContact } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/dialog";
import { EmptyState, PageMeta } from "@/components/common/ErrorBoundary";
import { toast } from "@/stores/toastStore";

type PropertyFormValues = z.infer<typeof propertySchema>;

export function PropertiesListPage() {
  const { user } = useAuthStore();
  const queryClient = useQueryClient();

  const { data: properties = [], isLoading } = useQuery({
    queryKey: ["properties", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from("properties")
        .select("*")
        .eq("is_archived", false)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Property[];
    },
  });

  const toggleActive = async (prop: Property) => {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from("properties").update({ is_active: !prop.is_active }).eq("id", prop.id);
    if (error) {
      toast({ title: "Update failed", description: error.message, variant: "destructive" });
    } else {
      queryClient.invalidateQueries({ queryKey: ["properties"] });
    }
  };

  return (
    <div className="space-y-6">
      <PageMeta title="Properties" noIndex />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Properties</h1>
          <p className="text-sm text-muted-foreground">Register homes, apartments, shops, or offices and manage contacts.</p>
        </div>
        <Button asChild>
          <Link to="/dashboard/properties/new"><Plus className="h-4 w-4" /> Register Property</Link>
        </Button>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading properties...</p>
      ) : properties.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No properties yet"
          description="Register your first house, apartment, or office to generate entrance QR codes."
          action={<Button asChild><Link to="/dashboard/properties/new">Add Property</Link></Button>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {properties.map((p) => (
            <Card key={p.id}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{p.name}</CardTitle>
                    <CardDescription className="capitalize">{p.property_type.replace("_", " ")} • {p.city || p.country}</CardDescription>
                  </div>
                  <Badge variant={p.is_active ? "success" : "secondary"}>
                    {p.is_active ? "Active" : "Paused"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="line-clamp-2 text-xs text-muted-foreground">{p.welcome_message}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  <div className="flex items-center gap-2 text-xs">
                    <Switch checked={p.is_active} onCheckedChange={() => toggleActive(p)} aria-label="Toggle property active" />
                    <span>{p.is_active ? "Enabled" : "Disabled"}</span>
                  </div>
                  <div className="flex gap-2">
                    <Button asChild size="sm" variant="outline">
                      <Link to={`/dashboard/properties/${p.id}`}>Manage</Link>
                    </Button>
                    <Button asChild size="sm">
                      <Link to={`/dashboard/qr?propertyId=${p.id}`}><QrCode className="h-4 w-4" /></Link>
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function PropertyFormPage({ mode }: { mode: "create" | "edit" }) {
  const { propertyId } = useParams<{ propertyId: string }>();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { profile } = useAuthStore();
  const [saving, setSaving] = useState(false);

  const { data: existing } = useQuery({
    queryKey: ["property", propertyId],
    enabled: mode === "edit" && Boolean(propertyId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.from("properties").select("*").eq("id", propertyId).single();
      if (error) throw error;
      return data as Property;
    },
  });

  const { register, handleSubmit, formState: { errors } } = useForm<PropertyFormValues>({
    resolver: zodResolver(propertySchema),
    defaultValues: {
      name: "",
      propertyType: "house",
      ownerDisplayName: profile?.full_name || "Resident",
      primaryCountryCode: "+91",
      primaryContactNumber: (profile?.mobile_number || "").replace(/\D/g, "").slice(0, 10),
      primaryEmail: profile?.email || "",
      country: "India",
      state: "",
      city: "",
      addressLine: "",
      postalCode: "",
      preferredLanguage: profile?.preferred_language || "en",
      timezone: profile?.timezone || "Asia/Kolkata",
      welcomeMessage: "Welcome! Please ring the doorbell or leave a message below.",
      unavailableMessage: "We are currently unable to answer live calls. Please leave a message or delivery note.",
      deliveryInstructions: "Please wait for instructions in chat before leaving any parcel.",
    },
    values: existing
      ? {
          name: existing.name,
          propertyType: existing.property_type,
          ownerDisplayName: existing.owner_display_name,
          primaryCountryCode: "+91",
          primaryContactNumber: (existing.primary_contact_number ?? "").replace(/\D/g, "").slice(0, 10),
          primaryEmail: existing.primary_email ?? "",
          country: existing.country,
          state: existing.state,
          city: existing.city,
          addressLine: existing.address_line ?? "",
          postalCode: existing.postal_code ?? "",
          preferredLanguage: existing.preferred_language,
          timezone: existing.timezone,
          welcomeMessage: existing.welcome_message,
          unavailableMessage: existing.unavailable_message,
          deliveryInstructions: existing.delivery_instructions,
        }
      : undefined,
  });

  const onSubmit = async (values: PropertyFormValues) => {
    setSaving(true);
    try {
      const supabase = getSupabaseClient();
      if (mode === "create") {
        const { data: newId, error } = await supabase.rpc("create_property_with_defaults", {
          p_name: values.name,
          p_property_type: values.propertyType,
          p_owner_display_name: values.ownerDisplayName,
          p_primary_country_code: values.primaryCountryCode,
          p_primary_contact_number: values.primaryContactNumber || null,
          p_primary_email: values.primaryEmail || null,
          p_country: values.country,
          p_state: values.state,
          p_city: values.city,
          p_address_line: values.addressLine || null,
          p_postal_code: values.postalCode || null,
          p_preferred_language: values.preferredLanguage,
          p_timezone: values.timezone,
          p_welcome_message: values.welcomeMessage,
          p_unavailable_message: values.unavailableMessage,
          p_delivery_instructions: values.deliveryInstructions,
        });
        if (error) throw error;
        toast({ title: "Property registered!", variant: "success" });
        await queryClient.invalidateQueries({ queryKey: ["properties"] });
        if (typeof newId === "string" && newId.length > 0) {
          await queryClient.invalidateQueries({ queryKey: ["property", newId] });
          navigate(`/dashboard/properties/${newId}`);
        } else {
          navigate("/dashboard/properties");
        }
      } else if (propertyId) {
        const { error } = await supabase
          .from("properties")
          .update({
            name: values.name,
            property_type: values.propertyType,
            owner_display_name: values.ownerDisplayName,
            primary_country_code: values.primaryCountryCode,
            primary_contact_number: values.primaryContactNumber || null,
            primary_email: values.primaryEmail || null,
            country: values.country,
            state: values.state,
            city: values.city,
            address_line: values.addressLine || null,
            postal_code: values.postalCode || null,
            preferred_language: values.preferredLanguage,
            timezone: values.timezone,
            welcome_message: values.welcomeMessage,
            unavailable_message: values.unavailableMessage,
            delivery_instructions: values.deliveryInstructions,
          })
          .eq("id", propertyId);
        if (error) throw error;
        toast({ title: "Property updated", variant: "success" });
        queryClient.invalidateQueries({ queryKey: ["properties"] });
        navigate(`/dashboard/properties/${propertyId}`);
      }
    } catch (err) {
      toast({ title: "Failed to save property", description: err instanceof Error ? err.message : "Error", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageMeta title={mode === "create" ? "Register Property" : "Edit Property"} noIndex />
      <h1 className="text-2xl font-bold">{mode === "create" ? "Register New Property" : "Edit Property"}</h1>
      <Card>
        <CardContent className="pt-6">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="p-name">Property Name</Label>
                <Input id="p-name" placeholder="e.g. Maple Villa" {...register("name")} />
                {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-type">Property Type</Label>
                <NativeSelect id="p-type" {...register("propertyType")}>
                  {PROPERTY_TYPES.map((pt) => (
                    <option key={pt.value} value={pt.value}>{t(pt.key)}</option>
                  ))}
                </NativeSelect>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="p-disp">Owner Display Name (Public)</Label>
                <Input id="p-disp" {...register("ownerDisplayName")} />
                {errors.ownerDisplayName && <p className="text-xs text-destructive">{errors.ownerDisplayName.message}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-email">Primary Email (Private)</Label>
                <Input id="p-email" type="email" {...register("primaryEmail")} />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="p-cc">Country Code</Label>
                <NativeSelect id="p-cc" {...register("primaryCountryCode")}>
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>{c.label}</option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="p-phone">Primary Contact Number (Private)</Label>
                <Input
                  id="p-phone"
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={10}
                  placeholder="10-digit mobile number"
                  {...register("primaryContactNumber", {
                    onChange: (e) => {
                      e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
                    },
                  })}
                />
                {errors.primaryContactNumber && (
                  <p className="text-xs text-destructive">{errors.primaryContactNumber.message}</p>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="p-country">Country</Label>
                <Input id="p-country" {...register("country")} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-state">State / Province</Label>
                <Input id="p-state" {...register("state")} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-city">City</Label>
                <Input id="p-city" {...register("city")} />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="p-addr">Street Address (Optional, Private)</Label>
                <Input id="p-addr" {...register("addressLine")} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-zip">Postal Code (Optional)</Label>
                <Input id="p-zip" {...register("postalCode")} />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="p-lang">Default Visitor Language</Label>
                <NativeSelect id="p-lang" {...register("preferredLanguage")}>
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>{l.label}</option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="p-tz">Time Zone</Label>
                <NativeSelect id="p-tz" {...register("timezone")}>
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>{tz}</option>
                  ))}
                </NativeSelect>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="p-welcome">Visitor Welcome Message</Label>
              <Textarea id="p-welcome" {...register("welcomeMessage")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-unavail">Unavailable / Async Fallback Message</Label>
              <Textarea id="p-unavail" {...register("unavailableMessage")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-deliv">Approved Delivery Instructions</Label>
              <Textarea id="p-deliv" {...register("deliveryInstructions")} />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => navigate(-1)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? "Saving..." : mode === "create" ? "Create Property" : "Save Changes"}</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export function PropertyDetailPage() {
  const { propertyId } = useParams<{ propertyId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [cName, setCName] = useState("");
  const [cRel, setCRel] = useState("Family");
  const [cCode, setCCode] = useState("+91");
  const [cPhone, setCPhone] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cPublic, setCPublic] = useState(false);

  const { data: property, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["property", propertyId],
    enabled: Boolean(propertyId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error: qErr } = await supabase.from("properties").select("*").eq("id", propertyId).maybeSingle();
      if (qErr) throw qErr;
      return (data as Property | null) ?? null;
    },
  });

  const { data: contacts = [] } = useQuery({
    queryKey: ["property-contacts", propertyId],
    enabled: Boolean(propertyId),
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase.from("property_contacts").select("*").eq("property_id", propertyId).order("created_at");
      if (error) throw error;
      return data as PropertyContact[];
    },
  });

  const addContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!propertyId || !cName.trim()) return;
    if (cPhone.trim() && !/^[0-9]{10}$/.test(cPhone.trim())) {
      toast({ title: "Enter a valid 10-digit mobile number (numbers only)", variant: "destructive" });
      return;
    }
    const supabase = getSupabaseClient();
    const { error } = await supabase.from("property_contacts").insert({
      property_id: propertyId,
      contact_name: cName.trim(),
      relationship_or_designation: cRel.trim(),
      country_code: cCode,
      mobile_number: cPhone.trim() || null,
      email: cEmail.trim() || null,
      display_publicly: cPublic,
    });
    if (error) {
      toast({ title: "Failed to add contact", description: error.message, variant: "destructive" });
    } else {
      setCName("");
      setCPhone("");
      setCEmail("");
      setCPublic(false);
      queryClient.invalidateQueries({ queryKey: ["property-contacts", propertyId] });
      toast({ title: "Contact saved", variant: "success" });
    }
  };

  const deleteContact = async (id: string) => {
    const supabase = getSupabaseClient();
    await supabase.from("property_contacts").delete().eq("id", id);
    queryClient.invalidateQueries({ queryKey: ["property-contacts", propertyId] });
  };

  const deleteProperty = async () => {
    if (!propertyId || !window.confirm("Permanently delete this property and all its QR codes and visitor history?")) return;
    const supabase = getSupabaseClient();
    const { error } = await supabase.from("properties").delete().eq("id", propertyId);
    if (error) {
      toast({ title: "Delete failed", description: error.message, variant: "destructive" });
    } else {
      toast({ title: "Property deleted", variant: "success" });
      navigate("/dashboard/properties");
    }
  };

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Loading property...</p>;
  }

  if (isError || !property) {
    return (
      <Card className="mx-auto max-w-lg p-6 space-y-3">
        <h2 className="text-lg font-semibold text-destructive">Unable to load property</h2>
        <p className="text-sm text-muted-foreground">
          {(error as { message?: string } | null)?.message ||
            "This property could not be found or you do not have permission to view it."}
        </p>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => refetch()}>Retry</Button>
          <Button asChild size="sm"><Link to="/dashboard/properties">Back to Properties</Link></Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <PageMeta title={property.name} noIndex />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{property.name}</h1>
          <p className="text-sm text-muted-foreground capitalize">{property.property_type.replace("_", " ")} • {property.city} {property.country}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to={`/dashboard/properties/${property.id}/edit`}><Edit className="h-4 w-4" /> Edit</Link>
          </Button>
          <Button asChild size="sm">
            <Link to={`/dashboard/qr?propertyId=${property.id}`}><QrCode className="h-4 w-4" /> QR Codes</Link>
          </Button>
          <Button variant="destructive" size="sm" onClick={deleteProperty}>
            <Trash2 className="h-4 w-4" /> Delete
          </Button>
        </div>
      </div>

      {/* Contacts Management */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><UserPlus className="h-4 w-4 text-primary" /> Property Contact Directory</CardTitle>
          <CardDescription>
            Contact numbers remain private unless explicitly enabled for public display. To receive browser calls, invite family members under Family & Members.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <form onSubmit={addContact} className="grid gap-3 rounded-lg border bg-muted/20 p-4 sm:grid-cols-6">
            <Input placeholder="Contact Name *" required value={cName} onChange={(e) => setCName(e.target.value)} className="sm:col-span-2" />
            <Input placeholder="Relationship" value={cRel} onChange={(e) => setCRel(e.target.value)} />
            <NativeSelect value={cCode} onChange={(e) => setCCode(e.target.value)}>
              {COUNTRY_CODES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
            </NativeSelect>
            <Input
              type="tel"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={10}
              placeholder="Mobile Number (10 digits)"
              value={cPhone}
              onChange={(e) => setCPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
            />
            <Input placeholder="Email (Optional)" type="email" value={cEmail} onChange={(e) => setCEmail(e.target.value)} />
            <div className="flex items-center justify-between gap-2 sm:col-span-6">
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={cPublic} onChange={(e) => setCPublic(e.target.checked)} />
                <span>Display publicly on visitor QR portal (default: private)</span>
              </label>
              <Button type="submit" size="sm"><Plus className="h-4 w-4" /> Add Contact</Button>
            </div>
          </form>

          <div className="space-y-2">
            {contacts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No additional contacts saved yet.</p>
            ) : (
              contacts.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                  <div>
                    <p className="font-medium">{c.contact_name} <span className="text-xs text-muted-foreground">({c.relationship_or_designation})</span></p>
                    <p className="text-xs text-muted-foreground">
                      {c.mobile_number ? `${c.country_code} ${c.mobile_number}` : "No phone"} • {c.email || "No email"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={c.display_publicly ? "warning" : "secondary"}>
                      {c.display_publicly ? "Public" : "Private"}
                    </Badge>
                    <Button variant="ghost" size="icon" onClick={() => deleteContact(c.id)} aria-label="Remove contact">
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
