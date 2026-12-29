import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import { useFactoryAccess } from '../../../contexts/FactoryAccessContext';
import { assignTeammate, loadCover, loadFloor, type FloorData, type Teammate } from '../../../lib/factoryFloor';
import { isSupabaseConfigured } from '../../../lib/supabaseClient';

type Floor = { factoryId: string; data: FloorData; assign: (userId: string, orderId: string, on: boolean) => Promise<void> };
const FloorContext = createContext<Floor | null>(null);
/** Null outside the factory workspace, and until pictures and people are known; every page still works without them. */
export const useFloor = () => useContext(FloorContext);

/** Each page mounts its own workspace; the last answer keeps pictures and faces from flashing between pages. */
let last: { key: string; data: FloorData } | null = null;
const EVENTS = ['focus', 'ceriga-orders-updated', 'ceriga-manufacturer-data-updated'];
export function FloorProvider({ children }: { children: ReactNode }) {
  const { access, ready } = useFactoryAccess(), { user } = useAuth();
  const factoryId = isSupabaseConfigured && ready && access?.permissions?.includes('view_orders') ? access.factoryId : null;
  const key = factoryId && user ? user.id + factoryId : null;
  const [state, setState] = useState(last), asked = useRef(0);
  useEffect(() => { if (state) last = state; }, [state]);
  const refresh = useCallback(async () => {
    if (!key) return;
    const mine = ++asked.current;
    try { const data = await loadFloor(); if (mine === asked.current) setState({ key, data }); } catch { /* Drawings are shown instead. */ }
  }, [key]);
  useEffect(() => {
    void refresh();
    let checked = Date.now();
    const update = () => { if (Date.now() - checked > 20_000) { checked = Date.now(); void refresh(); } };
    EVENTS.forEach(name => window.addEventListener(name, update));
    return () => { asked.current++; EVENTS.forEach(name => window.removeEventListener(name, update)); };
  }, [refresh]);
  const assign = useCallback(async (userId: string, orderId: string, on: boolean) => {
    const change = (add: boolean) => setState(old => old && { ...old, data: { ...old.data, people: { ...old.data.people, [orderId]: [...(old.data.people[orderId] ?? []).filter(id => id !== userId), ...(add ? [userId] : [])] } } });
    asked.current++; change(on);
    try { await assignTeammate(userId, orderId, on); } catch (error) { change(!on); throw error; }
  }, []);
  const value = useMemo(() => state && factoryId && state.key === key ? { factoryId, data: state.data, assign } : null, [state, factoryId, key, assign]);
  return <FloorContext.Provider value={value}>{children}</FloorContext.Provider>;
}

export function usePeople(orderId: string): Teammate[] {
  const floor = useFloor();
  return (floor?.data.people[orderId] ?? []).flatMap(id => floor!.data.team.find(person => person.id === id) ?? []);
}

/** The order's real front picture once it is on screen, or its artwork when it came without one, else null. */
export function useCover(orderId: string | undefined, target: { current: Element | null }) {
  const floor = useFloor(), front = orderId ? floor?.data.covers[orderId] : undefined, documentId = front ?? (orderId ? floor?.data.art?.[orderId] : undefined), factoryId = floor?.factoryId;
  const [picture, setPicture] = useState<{ id: string; url: string } | null>(null);
  useEffect(() => {
    if (!documentId || !factoryId || !orderId || !target.current) return;
    let active = true;
    const start = () => void loadCover(orderId, factoryId, documentId).then(url => { if (active && url) setPicture({ id: documentId, url }); });
    const seen = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { seen.disconnect(); start(); } }, { rootMargin: '200px' });
    seen.observe(target.current);
    return () => { active = false; seen.disconnect(); };
  }, [orderId, documentId, factoryId, target]);
  return picture && picture.id === documentId ? { url: picture.url, artwork: !front } : null;
}
