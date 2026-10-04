import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://hqtgigjvzjhiaemrnvem.supabase.co";
const supabasePublishableKey = "sb_publishable_Ztfxt9-VlSUSK3MczdA58g_aEk-vtTo";

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
