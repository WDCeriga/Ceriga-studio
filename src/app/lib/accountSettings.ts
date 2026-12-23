import { getSupabase, isSupabaseConfigured } from './supabaseClient';

/**
 * Keeps Settings (profile photo, address, billing details and choices) on the account, so they are the same on
 * every device. This device keeps a copy for instant loading; `profiles.display_prefs.settings` is the shared one.
 */
export const SETTINGS_KEY = 'ceriga.settings';
export const SETTINGS_EVENT = 'ceriga:settings-changed';
const SYNC_KEY = 'ceriga.settings.sync';
type Values = Record<string, unknown>;
/** Whose settings this device holds, and whether an edit here has not reached the account yet. */
type Sync = { owner?: string; pending?: boolean };

const read = <T extends object>(key: string): T => { try { return (JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}) as T; } catch { return {} as T; } };
const mark = (sync: Sync) => localStorage.setItem(SYNC_KEY, JSON.stringify(sync));
const filled = (value: unknown): boolean => value && typeof value === 'object' ? Object.values(value).some(filled) : value !== undefined && value !== null && value !== '';

/** First time on this device: the account wins, and anything only this device has is added to it. */
export function joinSettings(account: Values, device: Values): Values {
  const joined: Values = { ...device };
  for (const [key, value] of Object.entries(account)) if (filled(value) || !filled(device[key])) joined[key] = value;
  return joined;
}

async function profilePrefs(owner: string): Promise<Values> {
  const { data, error } = await getSupabase().from('profiles').select('display_prefs').eq('id', owner).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('No profile yet');
  return ((data as { display_prefs?: Values }).display_prefs ?? {}) as Values;
}

async function push(owner: string) {
  const sent = localStorage.getItem(SETTINGS_KEY);
  const prefs = await profilePrefs(owner);
  // Other parts of the site keep their own choices beside these: only "settings" is replaced.
  const { error } = await getSupabase().from('profiles').update({ display_prefs: { ...prefs, settings: read<Values>(SETTINGS_KEY) } }).eq('id', owner);
  if (error) throw error;
  if (read<Sync>(SYNC_KEY).owner === owner && localStorage.getItem(SETTINGS_KEY) === sent) mark({ owner });
}

// One at a time, in order, so an older save can never land after a newer one.
let queue: Promise<unknown> = Promise.resolve();
const inTurn = (job: () => Promise<void>) => { const next = queue.then(job).catch(() => { /* kept on this device and sent next time */ }); queue = next; return next; };

/** Call after an edit has been saved on this device. */
export function settingsEdited() {
  const sync = read<Sync>(SYNC_KEY);
  mark({ ...sync, pending: true });
  window.dispatchEvent(new Event(SETTINGS_EVENT));
  if (isSupabaseConfigured && sync.owner) void inTurn(() => push(sync.owner!));
}

/** Bring this device and the account together (on opening the site, and on coming back to it). */
export function syncSettings(owner: string | null | undefined): Promise<void> {
  if (!isSupabaseConfigured || !owner) return Promise.resolve();
  return inTurn(async () => {
    let sync = read<Sync>(SYNC_KEY);
    if (sync.owner && sync.owner !== owner) {
      // Someone else used this device before: their photo and address are not this person's.
      localStorage.removeItem(SETTINGS_KEY); mark({}); sync = {};
      window.dispatchEvent(new Event(SETTINGS_EVENT));
    }
    if (sync.owner && sync.pending) return push(owner);
    const before = localStorage.getItem(SETTINGS_KEY);
    const account = (await profilePrefs(owner)).settings as Values | undefined;
    // Edited while the account was being read: that edit is the newest.
    const edited = localStorage.getItem(SETTINGS_KEY) !== before;
    const device = read<Values>(SETTINGS_KEY);
    const next = !account || edited ? device : sync.owner ? account : joinSettings(account, device);
    if (JSON.stringify(next) !== JSON.stringify(device)) {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(SETTINGS_EVENT));
    }
    mark({ owner });
    if (filled(next) && JSON.stringify(next) !== JSON.stringify(account)) await push(owner);
  });
}
