import { getSupabase, isSupabaseConfigured } from './supabaseClient';

/**
 * Builder session tracking for the superadmin Statistics page.
 * Records active time (visible tab with input in the last minute), steps, first edit, tool use, saves,
 * artwork uploads, tech pack exports and order starts. Tracking is best effort: it never blocks or breaks the builder.
 */
export type BuilderFeature = 'sizing' | 'fabrics' | 'construction' | 'artwork' | 'labels_packaging' | 'quantities' | 'review';
export type BuilderEventType = 'step_viewed' | 'first_edit' | 'feature_used' | 'design_saved' | 'artwork_uploaded' | 'artwork_upload_failed' | 'techpack_exported' | 'techpack_export_failed' | 'order_started' | 'session_ended';
type QueuedEvent = { type: BuilderEventType; step?: number; feature?: BuilderFeature; quantity?: number; at: string };
type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }>;

/** Builder step id → tool group used in Statistics → Builder → Feature adoption. */
export function featureForStep(step: number): BuilderFeature {
  if (step === 1) return 'sizing';
  if (step === 2) return 'fabrics';
  if (step >= 3 && step <= 8) return 'construction';
  if (step === 9) return 'artwork';
  if (step === 10 || step === 11) return 'labels_packaging';
  if (step === 12) return 'quantities';
  return 'review';
}
export const deviceFor = (width: number): 'desktop' | 'tablet' | 'mobile' => width < 768 ? 'mobile' : width < 1100 ? 'tablet' : 'desktop';

const MAX_QUEUE = 240, IDLE_MS = 60_000, TICK_MS = 5_000, FLUSH_MS = 20_000, MAX_BATCH = 60;

export class BuilderTracker {
  readonly id: string;
  private queue: QueuedEvent[] = [];
  private uses = new Map<BuilderFeature, number>();
  private activeMs = 0;
  private lastInput: number;
  private lastTick: number;
  private step: number;
  private project: string | null;
  private edited = false;
  private started: Promise<boolean> | null = null;
  private flushing: Promise<void> | null = null;
  private stopped = false;
  private timers: ReturnType<typeof setInterval>[] = [];
  private cleanup: (() => void)[] = [];

  constructor(private readonly rpc: Rpc, private readonly options: { project: string | null; garment: string | null; step: number; device: 'desktop' | 'tablet' | 'mobile'; now?: () => number; id?: string }) {
    this.id = options.id ?? crypto.randomUUID();
    this.step = options.step;
    this.project = options.project;
    this.lastInput = this.lastTick = this.now();
  }

  private now() { return this.options.now ? this.options.now() : Date.now(); }
  private visible() { return typeof document === 'undefined' || document.visibilityState === 'visible'; }

  /** Starts the session and the activity listeners. Safe to call once. */
  start() {
    if (this.started) return this.started;
    this.started = Promise.resolve(this.rpc('builder_session_start', { p_session: this.id, p_project: this.project, p_garment: this.options.garment, p_device: this.options.device, p_step: this.step }))
      .then(({ error }) => !error).catch(() => false);
    this.push('step_viewed', { step: this.step });
    if (typeof window !== 'undefined') {
      const input = () => { this.tick(); this.lastInput = this.now(); };
      const hidden = () => { this.tick(); if (!this.visible()) void this.flush(); };
      const leave = () => { this.end(); };
      for (const name of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(name, input, { passive: true });
      document.addEventListener('visibilitychange', hidden);
      window.addEventListener('pagehide', leave);
      this.cleanup.push(() => { for (const name of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.removeEventListener(name, input); document.removeEventListener('visibilitychange', hidden); window.removeEventListener('pagehide', leave); });
      this.timers.push(setInterval(() => this.tick(), TICK_MS), setInterval(() => void this.flush(), FLUSH_MS));
    }
    return this.started;
  }

  /** Adds elapsed time only while the tab is visible and the customer interacted within the last minute. */
  tick() {
    const now = this.now();
    if (this.visible() && now - this.lastInput <= IDLE_MS) this.activeMs += Math.max(0, Math.min(now - this.lastTick, IDLE_MS));
    this.lastTick = now;
  }
  get activeSeconds() { return Math.floor(this.activeMs / 1000); }

  private push(type: BuilderEventType, extra: Omit<QueuedEvent, 'type' | 'at'> = {}) {
    if (this.stopped) return;
    this.queue.push({ type, ...extra, at: new Date(this.now()).toISOString() });
    if (this.queue.length >= MAX_BATCH - 10) void this.flush();
  }

  setStep(step: number) { if (step === this.step || step < 1 || step > 13) return; this.tick(); this.step = step; this.push('step_viewed', { step }); }
  setProject(project: string | null) { if (project) this.project = project; }
  /** Called for every design change; the first one marks the first edit, later ones count tool use by step. */
  edit() {
    const feature = featureForStep(this.step);
    if (!this.edited) { this.edited = true; this.push('first_edit', { step: this.step, feature }); }
    this.uses.set(feature, (this.uses.get(feature) ?? 0) + 1);
  }
  record(type: Exclude<BuilderEventType, 'first_edit' | 'feature_used' | 'step_viewed' | 'session_ended'>, quantity = 1) {
    this.push(type, { step: this.step, feature: type.startsWith('artwork') ? 'artwork' : type.startsWith('techpack') ? 'review' : undefined, quantity: Math.max(1, Math.min(1000, Math.round(quantity))) });
  }

  /** Keeps unsent events for the next attempt, capped so an offline tab cannot grow without limit. */
  private requeue(batch: QueuedEvent[]) { this.queue = [...batch, ...this.queue].slice(-MAX_QUEUE); }

  /** Sends queued events and active time. Never throws; failed batches are kept for the next attempt. */
  flush(): Promise<void> {
    if (this.flushing) return this.flushing;
    this.tick();
    for (const [feature, count] of this.uses) this.queue.push({ type: 'feature_used', feature, quantity: Math.min(count, 1000), at: new Date(this.now()).toISOString() });
    this.uses.clear();
    const batch = this.queue.splice(0, MAX_BATCH);
    const run = (async () => {
      if (!(await (this.started ?? Promise.resolve(false)))) { this.requeue(batch); return; }
      try {
        const { error } = await this.rpc('builder_session_track', { p_session: this.id, p_active_seconds: this.activeSeconds, p_last_step: this.step, p_project: this.project, p_events: batch });
        if (error) throw new Error(error.message);
      } catch { if (!this.stopped) this.requeue(batch); }
    })();
    this.flushing = run.finally(() => { this.flushing = null; });
    return this.flushing;
  }

  /** Ends the session (leaving the builder or closing the tab). */
  end() {
    if (this.stopped) return Promise.resolve();
    this.push('session_ended', { step: this.step });
    const done = this.flush();
    this.stopped = true;
    this.timers.forEach(clearInterval); this.timers = [];
    this.cleanup.forEach(f => f()); this.cleanup = [];
    return done;
  }
}

let current: BuilderTracker | null = null;

/** Starts tracking for the open builder; returns a stop function. No-op without a configured, signed-in database. */
export function startBuilderTracking(options: { project: string | null; garment: string | null; step: number; signedIn: boolean }) {
  if (!isSupabaseConfigured || !options.signedIn || typeof window === 'undefined') return () => {};
  current?.end();
  const db = getSupabase();
  const tracker = new BuilderTracker((name, args) => db.rpc(name, args), { project: options.project, garment: options.garment, step: options.step, device: deviceFor(window.innerWidth) });
  current = tracker;
  void tracker.start();
  return () => { void tracker.end(); if (current === tracker) current = null; };
}
export const trackBuilderStep = (step: number) => current?.setStep(step);
export const trackBuilderProject = (project: string | null) => current?.setProject(project);
export const trackBuilderEdit = () => current?.edit();
export const trackBuilderEvent = (type: Parameters<BuilderTracker['record']>[0], quantity = 1) => current?.record(type, quantity);
