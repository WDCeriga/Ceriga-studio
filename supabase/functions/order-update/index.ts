import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

/**
 * The private phone link of one order (/update#<secret>). Nobody signs in: the secret is the key, and the database checks
 * it on every step (supabase/migrations/202612290011_order_update_link.sql). Answers { order } or { error: code }.
 */
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Cache-Control': 'private, no-store' };
const reply = (status: number, body: unknown) => Response.json(body, { status, headers: cors });
/** What the page has words for. Anything else is reported as a plain failure and never repeated to a stranger. */
const KNOWN = ['closed', 'limit', 'changed', 'date', 'words', 'photo'];
const MAX_PHOTOS = 6, MAX_BYTES = 4 * 1024 * 1024;

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (request.method !== 'POST') return reply(405, { error: 'failed' });
  if (Number(request.headers.get('content-length') ?? 0) > MAX_PHOTOS * MAX_BYTES + 100_000) return reply(413, { error: 'photo' });
  const server = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const photos = server.storage.from('progress-photos');
  const step = async (name: string, args: Record<string, unknown>) => {
    const { data, error } = await server.rpc(name, args);
    if (error) throw new Error(KNOWN.includes(error.message) ? error.message : 'failed');
    return data;
  };
  try {
    const form = request.headers.get('content-type')?.startsWith('multipart/form-data') ? await request.formData() : null;
    const body = form ? { token: form.get('token'), action: 'photos' } : await request.json();
    const token = String(body.token ?? '');
    let order;
    if (body.action === 'photos') {
      const files = (form?.getAll('photo') ?? []).filter((item): item is File => item instanceof File);
      if (!files.length || files.length > MAX_PHOTOS || files.some(file => file.size > MAX_BYTES)) throw new Error('photo');
      const pictures = await Promise.all(files.map(async file => new Uint8Array(await file.arrayBuffer())));
      if (pictures.some(bytes => bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff)) throw new Error('photo');
      const folder = await step('order_update_photo_folder', { p_token: token }), paths: string[] = [];
      try {
        for (const bytes of pictures) {
          const path = `${folder}/${crypto.randomUUID()}.jpg`;
          const { error } = await photos.upload(path, bytes, { contentType: 'image/jpeg', upsert: false });
          if (error) throw new Error('failed');
          paths.push(path);
        }
        order = await step('order_update_photos', { p_token: token, p_paths: paths });
      } catch (error) { if (paths.length) await photos.remove(paths); throw error; }
    } else if (body.action === 'report') {
      order = await step('order_update_report', { p_token: token, p_version: Number(body.version), p_date: body.date ?? null, p_reason: String(body.reason ?? '') });
    } else order = await step('order_update_open', { p_token: token });
    // Private files become links that last an hour.
    const [picture, shown] = await Promise.all([
      order.picture ? server.storage.from('order-uploads').createSignedUrl(order.picture, 3600).then(({ data }) => data?.signedUrl ?? null) : null,
      order.photos.length ? photos.createSignedUrls(order.photos, 3600).then(({ data }) => (data ?? []).flatMap(item => item.signedUrl ? [item.signedUrl] : [])) : [],
    ]);
    return reply(200, { order: { ...order, picture, photos: shown } });
  } catch (error) {
    const code = error instanceof Error && KNOWN.includes(error.message) ? error.message : 'failed';
    return reply(code === 'closed' ? 404 : code === 'limit' ? 429 : 400, { error: code });
  }
});
