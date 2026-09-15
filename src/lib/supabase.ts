import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://dyfaodbzjaaobcpyfahy.supabase.co";
const supabasePublishableKey = "sb_publishable_xiwt_m1miN3HdTNEnx2prQ_jTDMXatc";

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
