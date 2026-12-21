export const env = {
  appName: import.meta.env.VITE_APP_NAME || "NestDoor",
  appUrl: import.meta.env.VITE_APP_URL || "https://door.nestmategroup.online",
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL || "",
  supabaseKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "",
  turnstileSiteKey: import.meta.env.VITE_TURNSTILE_SITE_KEY || "",
  vapidPublicKey: import.meta.env.VITE_VAPID_PUBLIC_KEY || "",
  defaultLanguage: (import.meta.env.VITE_DEFAULT_LANGUAGE || "en") as "en" | "ml" | "hi" | "ar",
  defaultTimezone: import.meta.env.VITE_DEFAULT_TIMEZONE || "Asia/Kolkata",
  enableAudioCalls: import.meta.env.VITE_ENABLE_AUDIO_CALLS === "true",
  enableVideoCalls: import.meta.env.VITE_ENABLE_VIDEO_CALLS === "true",
  enableWebPush: import.meta.env.VITE_ENABLE_WEB_PUSH !== "false",
  enableTurn: import.meta.env.VITE_ENABLE_TURN === "true",
  turnUrls: (import.meta.env.VITE_TURN_URLS || "") as string,
  turnUsername: (import.meta.env.VITE_TURN_USERNAME || "") as string,
  turnCredential: (import.meta.env.VITE_TURN_CREDENTIAL || "") as string,
};

export const isSupabaseConfigured = Boolean(env.supabaseUrl && env.supabaseKey);
export const isTurnstileConfigured = Boolean(env.turnstileSiteKey);
export const isVapidConfigured = Boolean(env.vapidPublicKey);
