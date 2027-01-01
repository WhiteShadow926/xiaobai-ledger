const supabaseUrl = process.env.SUPABASE_URL?.trim();
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

if (!supabaseUrl || !serviceRoleKey) {
  console.log(
    '[keepalive] SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY secret is not configured yet. Skipping ping safely.'
  );
  process.exit(0);
}

const endpoint = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/keepalive_heartbeats`;
const payload = {
  id: 1,
  last_ping_at: new Date().toISOString(),
};

const response = await fetch(endpoint, {
  method: 'POST',
  headers: {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    'Content-Type': 'application/json',
    Prefer: 'resolution=merge-duplicates,return=representation',
  },
  body: JSON.stringify(payload),
});

if (!response.ok) {
  const errText = await response.text();
  console.error(`[keepalive] Failed with HTTP ${response.status}: ${errText}`);
  process.exit(1);
}

const data = await response.json();
console.log('[keepalive] Supabase Free Tier heartbeat recorded:', JSON.stringify(data));
