import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../i18n/i18n';
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "./AuthContext";
import {
  clearAllNotifications,
  deleteNotification,
  fetchBrandNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  sameNotifications,
  type AppNotification,
} from "../data/notifications";

/** How often notifications refresh while the tab is visible (they also refresh when the tab regains focus). */
const NOTIFICATIONS_REFRESH_MS = 60_000;

type NotificationsContextValue = {
  items: AppNotification[];
  unread: number;
  markRead: (id: string) => void;
  markAllRead: () => void;
  remove: (id: string) => void;
  clearAll: () => void;
};

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, authReady, usingSupabase, user } = useAuth();
  const currentAccount=useRef(user?.id);currentAccount.current=user?.id;
  const [items, setItems] = useState<AppNotification[]>([]);

  const refresh = useCallback(async () => {
    if (!authReady) return;
    if (usingSupabase && !isAuthenticated) {
      setItems([]);
      return;
    }
    try {
      const account=user?.id;const next=await fetchBrandNotifications();
      // Keep the same list when nothing changed, so the bell and every page using it do not redraw.
      if(currentAccount.current===account)setItems(prev=>sameNotifications(prev,next)?prev:next);
    } catch {
      if(currentAccount.current===user?.id)setItems([]);
    }
  }, [authReady, isAuthenticated, usingSupabase, user?.id]);

  useEffect(() => {
    setItems([]);void refresh();
    // Every minute while the tab is visible, and straight away when the user comes back to the tab.
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void refresh();},NOTIFICATIONS_REFRESH_MS);
    window.addEventListener('focus',refresh);
    return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);};
  }, [refresh]);

  const markRead = useCallback(
    (id: string) => {
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      void markNotificationRead(id).catch(() => void refresh());
    },
    [refresh],
  );

  const markAllRead = useCallback(() => {
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    void markAllNotificationsRead().catch(() => void refresh());
  }, [refresh]);

  const remove = useCallback(
    (id: string) => {
      setItems((prev) => prev.filter((n) => n.id !== id));
      void deleteNotification(id).catch(() => void refresh());
    },
    [refresh],
  );

  const clearAll = useCallback(() => {
    setItems([]);
    void clearAllNotifications().catch(() => void refresh());
  }, [refresh]);

  const unread = items.filter((n) => !n.read).length;

  const value = useMemo(
    () => ({ items, unread, markRead, markAllRead, remove, clearAll }),
    [items, unread, markRead, markAllRead, remove, clearAll],
  );

  return (
    <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>
  );
}

export function useNotifications() {
  useCerigaTranslation();

  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error("useNotifications must be used within NotificationsProvider");
  }
  return ctx;
}
