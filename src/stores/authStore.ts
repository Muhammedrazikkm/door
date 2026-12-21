import { create } from "zustand";
import type { Session, User } from "@supabase/supabase-js";
import type { Profile } from "@/types/database";
import { getSupabaseClient } from "@/services/supabase/client";
import { isSupabaseConfigured } from "@/lib/env";
import { clearPrivateLocalCache } from "@/lib/db";

interface AuthState {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  isAdmin: boolean;
  initialized: boolean;
  loading: boolean;
  setSession: (session: Session | null) => void;
  setProfile: (profile: Profile | null) => void;
  initialize: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  session: null,
  user: null,
  profile: null,
  isAdmin: false,
  initialized: false,
  loading: true,

  setSession: (session) =>
    set({
      session,
      user: session?.user ?? null,
    }),

  setProfile: (profile) => set({ profile }),

  initialize: async () => {
    if (!isSupabaseConfigured) {
      set({ initialized: true, loading: false });
      return;
    }

    const supabase = getSupabaseClient();
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      supabase.realtime.setAuth(data.session.access_token);
    }
    set({
      session: data.session,
      user: data.session?.user ?? null,
    });

    if (data.session?.user) {
      await get().refreshProfile();
    }

    supabase.auth.onAuthStateChange(async (_event, newSession) => {
      if (newSession?.access_token) {
        supabase.realtime.setAuth(newSession.access_token);
      }
      set({
        session: newSession,
        user: newSession?.user ?? null,
      });
      if (newSession?.user) {
        await get().refreshProfile();
      } else {
        set({ profile: null, isAdmin: false });
      }
    });

    set({ initialized: true, loading: false });
  },

  refreshProfile: async () => {
    if (!isSupabaseConfigured) return;
    const user = get().user;
    if (!user) return;
    const supabase = getSupabaseClient();

    const [{ data: profileData }, { data: roleData }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase.from("platform_roles").select("role").eq("user_id", user.id).maybeSingle(),
    ]);

    set({
      profile: (profileData as Profile | null) ?? null,
      isAdmin: Boolean(roleData),
    });
  },

  signOut: async () => {
    if (isSupabaseConfigured) {
      const supabase = getSupabaseClient();
      await supabase.auth.signOut();
    }
    await clearPrivateLocalCache();
    set({ session: null, user: null, profile: null, isAdmin: false });
  },
}));
