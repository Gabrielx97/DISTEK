import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://efhcbtdfeuuugidajvvc.supabase.co";
const supabasePublishableKey = "sb_publishable_DqMsn7tdnw9HcCWcfQxnfQ_24CyDH45";

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
