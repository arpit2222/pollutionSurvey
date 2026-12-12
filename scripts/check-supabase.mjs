import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
  process.exit(1);
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

console.log(`Testing Supabase connection to ${url} ...`);

const { data, error, status } = await supabase
  .from('submissions')
  .select('id, session_id, opened_at')
  .limit(3);

if (error) {
  if (status === 526 || String(error.message).includes('hibernation-pool')) {
    console.error('❌ Supabase project is PAUSED / HIBERNATING (HTTP 526).');
    console.error('   Fix: Open https://supabase.com/dashboard -> select your project -> click "Restore project".');
  } else if (error.code === '42P01' || String(error.message).includes('does not exist')) {
    console.error('⚠️  Connected to Supabase, but the "submissions" table does not exist yet.');
    console.error('   Fix: Paste supabase/schema.sql into Supabase SQL Editor and click Run.');
  } else {
    console.error('❌ Supabase error:', status, error.code || '', error.message);
  }
  process.exit(1);
}

console.log(`✅ Supabase connected and "submissions" table is ready! (${data.length} sample row(s) returned)`);
