import { createClient } from '@supabase/supabase-js';

// These will be replaced with actual values from environment
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://your-project.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'your-anon-key';
const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Local API function invocation helper
export async function invokeFunction<T>(
  functionName: string,
  body: Record<string, unknown>
): Promise<T> {
  // Map function names to API endpoints
  const endpointMap: Record<string, string> = {
    'make-outbound-call': '/make-call',
    'enrich-lead': '/enrich-linkedin',
    'start-campaign': '/start-campaign',
  };

  const endpoint = endpointMap[functionName] || `/${functionName}`;

  const response = await fetch(`${apiUrl}${endpoint}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(error.error || `Error invoking ${functionName}`);
  }

  return response.json() as Promise<T>;
}
