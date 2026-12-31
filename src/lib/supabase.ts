import { createClient } from '@supabase/supabase-js';

// Valores publicos: la seguridad la dan las politicas RLS.
export const supabase = createClient(
  'https://tnnspwhidjuoxsipicjl.supabase.co',
  'sb_publishable_3tJNp6PWRcW2ucC1pEwzkg_BxhcwGtI',
);

/** Quita caracteres que rompen la sintaxis de filtros or() de PostgREST. */
export const safeTerm = (s: string) => s.replace(/[,()%*\\"]/g, ' ').trim();
