import { createClient } from '@supabase/supabase-js';

// Reemplaza esto con tu Project URL
const supabaseUrl = 'https://iicvuwiyopvcfmktbpnd.supabase.co';

// Reemplaza esto con tu clave anon/public
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlpY3Z1d2l5b3B2Y2Zta3RicG5kIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYwMDgyNzEsImV4cCI6MjEwMTU4NDI3MX0.olBVWIg9IG37A4WVsREl3qhqbZuG4c8D7g9TdBLNvRU';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);