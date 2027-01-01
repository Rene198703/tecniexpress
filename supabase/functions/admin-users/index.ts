// Crea usuarios y cambia claves. La clave secreta vive solo aqui, en Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': 'https://tecniexpress.netlify.app',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const secret = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, secret, { auth: { persistSession: false, autoRefreshToken: false } });

  const token = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
  const { data: caller } = await admin.auth.getUser(token);
  if (!caller?.user) return reply({ error: 'Sesión no válida' }, 401);
  const { data: me } = await admin.from('profiles').select('role,active').eq('id', caller.user.id).single();
  if (me?.role !== 'ADMIN' || !me.active) return reply({ error: 'Solo un administrador' }, 403);

  const body = await req.json();
  const password = String(body.password ?? '');
  if (password.length < 8) return reply({ error: 'La contraseña debe tener mínimo 8 caracteres' }, 400);

  if (body.action === 'password') {
    const { data: target } = await admin.from('profiles').select('is_system').eq('id', String(body.id)).single();
    if (target?.is_system && body.id !== caller.user.id) return reply({ error: 'No puedes cambiar esa contraseña' }, 403);
    const { error } = await admin.auth.admin.updateUserById(String(body.id), { password });
    return error ? reply({ error: error.message }, 400) : reply({ ok: true });
  }

  const username = String(body.username ?? '').trim().toLowerCase();
  const fullName = String(body.full_name ?? '').trim();
  const contact = String(body.email ?? '').trim().toLowerCase();
  const phone = String(body.phone ?? '').trim();
  if (!fullName || !/^[a-z0-9._-]{3,30}$/.test(username)) {
    return reply({ error: 'Falta el nombre o el usuario no es válido (3 a 30 letras o números, sin espacios)' }, 400);
  }
  const email = `${username}@usuarios.tecniexpress.netlify.app`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) return reply({ error: error.code === 'email_exists' ? 'Ese usuario ya existe' : error.message }, 400);

  const { error: profileError } = await admin.from('profiles').insert({
    id: data.user.id, full_name: fullName, username, email: contact || null, phones: phone ? [phone] : [],
    role: body.role === 'ADMIN' ? 'ADMIN' : 'TECHNICIAN',
  });
  if (profileError) {
    await admin.auth.admin.deleteUser(data.user.id);
    return reply({ error: profileError.message }, 400);
  }
  return reply({ ok: true });
});
