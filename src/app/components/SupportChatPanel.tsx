"use client";

import { BackButton } from './ui/BackButton';
import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Copy,
  ExternalLink,
  Package,
  Paperclip,
  PenTool,
  FolderOpen,
  UserRound,
  Maximize2,
  Minimize2,
  Pencil,
  Send,
  Trash2,
  X } from "lucide-react";
import { AppLink } from "./AppLink";
import { SUPPORT_FAQS, type SupportFaq } from "../data/supportChatFaq";
import {
  loadSupportChatSession,
  persistSupportChatSession,
  type SupportChatStoredMessage,
} from "../data/supportChatSession";
import { ScrollArea } from "./ui/scroll-area";
import { cn } from "./ui/utils";
import "../../styles/support-chat.css";

export type SupportChatMessage =
  | { id: string; role: "user"; text: string; imageSrc?: string }
  | { id: string; role: "assistant"; text: string };

function newId() {
  return crypto.randomUUID();
}

function revokeBlobUrl(src?: string) {
  if (src?.startsWith("blob:")) {
    try {
      URL.revokeObjectURL(src);
    } catch {
      /* ignore */
    }
  }
}

function getMessageCopyText(msg: SupportChatMessage): string {
  if (msg.role === "assistant") return msg.text;
  const parts: string[] = [];
  if (msg.text.trim()) parts.push(msg.text);
  if (msg.imageSrc) parts.push("[Image attachment]");
  return parts.join(parts.length > 1 ? "\n" : "") || "";
}

const WELCOME: SupportChatMessage = {
  id: "welcome",
  role: "assistant",
  text: "Hi, how can we help? Ask anything, send a photo, or pick a topic below.",
};

const TYPING_DURATION_MS = 3500;

const TOPIC_CARDS: { topic: SupportFaq["topic"]; title: string; text: string; icon: typeof Package }[] = [
  { topic: "Orders and payment", title: "Orders & delivery", text: "Track an order or ask about a quote", icon: Package },
  { topic: "Getting started", title: "Using the Builders", text: "Designing, artwork and tech packs", icon: PenTool },
  { topic: "Projects", title: "Projects & files", text: "Find, share or export your work", icon: FolderOpen },
  { topic: "Account", title: "Account", text: "Settings, addresses and your team", icon: UserRound },
];

function initialMessages(): SupportChatMessage[] {
  const loaded = loadSupportChatSession();
  if (!loaded?.length) return [WELCOME];
  return loaded.map((m) =>
    m.role === "assistant"
      ? { id: m.id, role: "assistant", text: m.text }
      : { id: m.id, role: "user", text: m.text, imageSrc: m.imageSrc },
  );
}

export type SupportChatPanelProps = {
  layout: "sheet" | "page";
  /** When embedded in the dashboard sheet, pass open state so typing timers cancel when closed. */
  sheetOpen?: boolean;
  onClose: () => void;
  desktopExpanded?: boolean;
  onDesktopExpandedChange?: (next: boolean) => void;
  className?: string;
};

export function SupportChatPanel({
  layout,
  sheetOpen = true,
  onClose,
  desktopExpanded = false,
  onDesktopExpandedChange,
  className,
}: SupportChatPanelProps) {
  const [messages, setMessages] = useState<SupportChatMessage[]>(initialMessages);
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formId = useId();
  const [keyboardInset, setKeyboardInset] = useState(0);

  useEffect(() => {
    persistSupportChatSession(messages as SupportChatStoredMessage[]);
  }, [messages]);

  const cancelPendingReply = useCallback(() => {
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    setIsTyping(false);
  }, []);

  const scheduleAssistantReply = useCallback(
    (text: string) => {
      cancelPendingReply();
      setIsTyping(true);
      typingTimerRef.current = setTimeout(() => {
        typingTimerRef.current = null;
        setIsTyping(false);
        setMessages((m) => [...m, { id: newId(), role: "assistant", text }]);
      }, TYPING_DURATION_MS);
    },
    [cancelPendingReply],
  );

  useEffect(() => {
    if (layout === "sheet" && !sheetOpen) {
      cancelPendingReply();
    }
  }, [layout, sheetOpen, cancelPendingReply]);

  useEffect(() => {
    return () => cancelPendingReply();
  }, [cancelPendingReply]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, isTyping]);

  useEffect(() => {
    if (layout === "page") {
      setKeyboardInset(0);
      return;
    }
    if (!sheetOpen) {
      setKeyboardInset(0);
      return;
    }
    const vv = window.visualViewport;
    if (!vv) return;
    const updateInset = () => {
      const gap = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      const bottomOverlap = Math.max(0, window.innerHeight - (vv.offsetTop + vv.height));
      setKeyboardInset(Math.max(gap, bottomOverlap));
    };
    updateInset();
    vv.addEventListener("resize", updateInset);
    vv.addEventListener("scroll", updateInset);
    return () => {
      vv.removeEventListener("resize", updateInset);
      vv.removeEventListener("scroll", updateInset);
    };
  }, [layout, sheetOpen]);

  const pushPair = useCallback(
    (faq: SupportFaq) => {
      if (isTyping) return;
      setMessages((m) => [...m, { id: newId(), role: "user", text: faq.question }]);
      scheduleAssistantReply(faq.answer);
    },
    [isTyping, scheduleAssistantReply],
  );

  const sendText = useCallback(() => {
    const t = draft.trim();
    if (!t || isTyping) return;
    setMessages((m) => [...m, { id: newId(), role: "user", text: t }]);
    setDraft("");
    scheduleAssistantReply(
      "Thanks for your message. A team member can follow up for account-specific help. Meanwhile, try a quick question below for instant answers.",
    );
  }, [draft, isTyping, scheduleAssistantReply]);

  const onPickImage = useCallback(
    (file: File | null) => {
      if (!file || !file.type.startsWith("image/") || isTyping) return;
      const imageSrc = URL.createObjectURL(file);
      setMessages((m) => [...m, { id: newId(), role: "user", text: "", imageSrc }]);
      if (fileInputRef.current) fileInputRef.current.value = "";
      scheduleAssistantReply(
        "We’ve received your image. If you need sizing or print feedback, add a short note in chat — our team reviews uploads during support hours.",
      );
    },
    [isTyping, scheduleAssistantReply],
  );

  const deleteMessage = useCallback((id: string) => {
    setMessages((prev) => {
      const target = prev.find((m) => m.id === id);
      if (target?.role === "user" && target.imageSrc) {
        revokeBlobUrl(target.imageSrc);
      }
      return prev.filter((m) => m.id !== id);
    });
    setEditingId((e) => (e === id ? null : e));
  }, []);

  const startEdit = useCallback((msg: SupportChatMessage) => {
    if (msg.role !== "user") return;
    setEditingId(msg.id);
    setEditDraft(msg.text || "");
  }, []);

  const saveEdit = useCallback(() => {
    if (!editingId) return;
    const next = editDraft.trim();
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== editingId || m.role !== "user") return m;
        return { ...m, text: next };
      }),
    );
    setEditingId(null);
    setEditDraft("");
  }, [editingId, editDraft]);

  const copyMessageText = useCallback((msg: SupportChatMessage) => {
    const t = getMessageCopyText(msg);
    if (!t) return;
    void navigator.clipboard.writeText(t).catch(() => {
      /* ignore */
    });
  }, []);

  const cancelEdit = useCallback(() => {
    setEditingId(null);
    setEditDraft("");
  }, []);

  const topicCards = TOPIC_CARDS.map((card) => ({ ...card, faq: SUPPORT_FAQS.find((f) => f.topic === card.topic) })).filter((c) => c.faq);
  const fresh = messages.every((m) => m.id === "welcome");

  return (
    <div className={cn("sc", layout === "page" && "sc-page", className)}>
      <header className="sc-head">
        <BackButton size="sm" iconOnly onClick={onClose} className={cn("sc-back", layout === "sheet" && "sc-back-sheet")}>Back</BackButton>
        <span className="sc-avatar" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M25.2 9.6A11 11 0 1 0 25.2 22.4" fill="none" stroke="currentColor" strokeWidth="4.6" strokeLinecap="round" /><circle cx="17.4" cy="16" r="3.6" fill="#e4322b" /></svg><i /></span>
        <div className="sc-title">
          <b>Chat with us</b>
          <span>Usually replies in a few minutes</span>
        </div>
        {layout === "sheet" && (
          <div className="sc-head-acts">
            <AppLink to="/support" onClick={() => onClose?.()} className="sc-icon" title="Open full chat page" aria-label="Open full chat page"><ExternalLink size={15} /></AppLink>
            {onDesktopExpandedChange && (
              <button type="button" onClick={() => onDesktopExpandedChange(!desktopExpanded)} className="sc-icon sc-desk" aria-label={desktopExpanded ? "Use narrow chat panel" : "Widen chat panel"}>
                {desktopExpanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
            )}
            <button type="button" onClick={onClose} className="sc-icon sc-desk" aria-label="Close"><X size={16} /></button>
          </div>
        )}
      </header>

      <ScrollArea className="min-h-0 flex-1">
        <div className="sc-thread">
          {messages.map((msg) => {
            const isEditing = editingId === msg.id && msg.role === "user";
            const canCopy = getMessageCopyText(msg).length > 0;
            return (
              <div key={msg.id} className="sc-msg" data-role={msg.role}>
                {msg.role === "assistant" && <span className="sc-avatar sc-avatar-sm" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M25.2 9.6A11 11 0 1 0 25.2 22.4" fill="none" stroke="currentColor" strokeWidth="4.6" strokeLinecap="round" /><circle cx="17.4" cy="16" r="3.6" fill="#e4322b" /></svg></span>}
                <div className="sc-msg-col">
                  <div className="sc-bubble">
                    {msg.role === "user" && msg.imageSrc && <img src={msg.imageSrc} alt="" className="sc-img" />}
                    {isEditing ? (
                      <div className="sc-edit" onClick={(e) => e.stopPropagation()}>
                        <textarea value={editDraft} onChange={(e) => setEditDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); cancelEdit(); } }} rows={Math.min(8, Math.max(2, editDraft.split("\n").length))} />
                        <div><button type="button" onClick={cancelEdit}>Cancel</button><button type="button" onClick={saveEdit}>Save</button></div>
                      </div>
                    ) : msg.role === "assistant" ? <p>{msg.text}</p> : (msg.text || msg.imageSrc) && <p>{msg.text || "Photo attachment"}</p>}
                  </div>
                  {!isEditing && (
                    <div className="sc-tools">
                      {canCopy && <button type="button" onClick={() => copyMessageText(msg)} aria-label="Copy message"><Copy size={13} /></button>}
                      {msg.role === "user" && (
                        <>
                          <button type="button" onClick={() => startEdit(msg)} aria-label="Edit message"><Pencil size={13} /></button>
                          <button type="button" onClick={() => deleteMessage(msg.id)} aria-label="Delete message"><Trash2 size={13} /></button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          {fresh && !isTyping && (
            <div className="sc-topics" role="group" aria-label="What can we help with?">
              {topicCards.map((c) => (
                <button key={c.topic} type="button" className="sc-topic" onClick={() => c.faq && pushPair(c.faq)}>
                  <span className="sc-topic-ic" aria-hidden="true"><c.icon size={16} /></span>
                  <b>{c.title}</b><span>{c.text}</span>
                </button>
              ))}
            </div>
          )}
          {isTyping && (
            <div className="sc-msg" data-role="assistant" aria-live="polite" aria-busy="true">
              <span className="sc-avatar sc-avatar-sm" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M25.2 9.6A11 11 0 1 0 25.2 22.4" fill="none" stroke="currentColor" strokeWidth="4.6" strokeLinecap="round" /><circle cx="17.4" cy="16" r="3.6" fill="#e4322b" /></svg></span>
              <div className="sc-bubble sc-typing" role="status"><span className="sr-only">Ceriga is typing</span><i /><i /><i /></div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      <div className="sc-compose" style={{ paddingBottom: `max(12px, env(safe-area-inset-bottom, 0px), ${keyboardInset}px)` }}>
        {!fresh && (
          <div className="sc-quick">
            {SUPPORT_FAQS.map((faq) => <button key={faq.id} type="button" disabled={isTyping} onClick={() => pushPair(faq)}>{faq.question}</button>)}
          </div>
        )}
        <form id={formId} className="sc-form" onSubmit={(e) => { e.preventDefault(); sendText(); }}>
          <input ref={fileInputRef} type="file" accept="image/*" className="sr-only" aria-label="Upload image" onChange={(e) => onPickImage(e.target.files?.[0] ?? null)} />
          <textarea value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendText(); } }} placeholder="Write a message…" rows={1} disabled={isTyping} aria-label="Message" />
          <div className="sc-form-row">
            <button type="button" disabled={isTyping} onClick={() => fileInputRef.current?.click()} className="sc-icon" aria-label="Attach an image" title="Attach an image"><Paperclip size={16} /></button>
            <span className="sc-hint">Quick answers are automatic. The team follows up on anything about your orders.</span>
            <button type="submit" disabled={!draft.trim() || isTyping} className="sc-send" aria-label="Send"><Send size={15} /></button>
          </div>
        </form>
      </div>
    </div>
  );
}
