// Editor TypeScript ambient declarations for Supabase Edge Functions (Deno runtime)
declare const Deno: {
  env: {
    get(key: string): string | undefined;
  };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

declare module "https://esm.sh/*" {
  const mod: any;
  export default mod;
  export const createClient: any;
  export type SupabaseClient = any;
}

declare module "npm:*" {
  const mod: any;
  export default mod;
}
