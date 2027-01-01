import { json, optionsResp, isDiscordAuthConfigured, getAuthSession } from '../_util.js';

export async function onRequestOptions({ request }) {
  return optionsResp(request);
}

export async function onRequestGet({ request, env }) {
  const configured = isDiscordAuthConfigured(env);
  if (!configured) {
    return json({
      configured: false,
      enforced: String(env?.REQUIRE_DISCORD_AUTH || '').toLowerCase() === 'true',
      authenticated: false,
      guild_name: env?.DISCORD_GUILD_NAME || '',
      user: null,
    }, 200, request);
  }
  const session = await getAuthSession(request, env);
  const validGuild = session && String(session.guild_id || '') === String(env.DISCORD_GUILD_ID || '').trim();
  if (!session || !validGuild) {
    return json({
      configured: true,
      enforced: true,
      authenticated: false,
      guild_name: env?.DISCORD_GUILD_NAME || '',
      user: null,
    }, 200, request);
  }
  return json({
    configured: true,
    enforced: true,
    authenticated: true,
    guild_name: env?.DISCORD_GUILD_NAME || '',
    user: {
      id: session.uid,
      username: session.username,
      display_name: session.display_name || session.username,
      avatar: session.avatar || '',
    },
  }, 200, request);
}
