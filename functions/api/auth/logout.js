import { json, optionsResp, clearSessionCookie } from '../_util.js';

export async function onRequestOptions({ request }) {
  return optionsResp(request);
}

export async function onRequestPost({ request }) {
  return json({ ok: true }, 200, request, { 'Set-Cookie': clearSessionCookie() });
}
