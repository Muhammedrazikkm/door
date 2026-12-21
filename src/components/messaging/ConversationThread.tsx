import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCheck, Flag, RotateCcw, Send, Smile, Trash2 } from "lucide-react";
import { APP_LIMITS, DEFAULT_QUICK_REPLIES } from "@/constants/limits";
import { localDb } from "@/lib/db";
import { getSupabaseClient } from "@/services/supabase/client";
import type { Message } from "@/types/database";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { MediaAttachmentPlayer } from "@/components/media/MediaRecorders";
import { toast } from "@/stores/toastStore";
import { formatRelativeTime } from "@/utils/format";

const QUICK_EMOJIS = ["👋", "📦", "👍", "🙏", "⏳", "✅"];

export function ConversationThread({
  conversationId,
  propertyId,
  currentUserId,
  senderRole,
  senderDisplayName,
  disabled = false,
}: {
  conversationId: string;
  propertyId: string;
  currentUserId: string;
  senderRole: "visitor" | "member";
  senderDisplayName: string;
  disabled?: boolean;
}) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [remoteTyping, setRemoteTyping] = useState(false);
  const [failedQueue, setFailedQueue] = useState<Array<{ key: string; body: string }>>([]);
  const [showEmojis, setShowEmojis] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const channelRef = useRef<ReturnType<ReturnType<typeof getSupabaseClient>["channel"]> | null>(null);

  // Restore draft from Dexie
  useEffect(() => {
    localDb.drafts.get(conversationId).then((draft) => {
      if (draft?.text) setText(draft.text);
    });
  }, [conversationId]);

  useEffect(() => {
    localDb.drafts.put({ conversationId, text, updatedAt: Date.now() }).catch(() => {});
  }, [conversationId, text]);

  const { data: messages = [] } = useQuery({
    queryKey: ["messages", conversationId],
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from("messages")
        .select("*, media_attachments(*)")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true })
        .limit(100);
      if (error) throw error;
      return data as Message[];
    },
  });

  // Mark read on open/update
  useEffect(() => {
    const supabase = getSupabaseClient();
    supabase
      .rpc("mark_conversation_read", { p_conversation_id: conversationId })
      .then(({ error }) => {
        if (!error) {
          queryClient.invalidateQueries({ queryKey: ["conversations"] });
          queryClient.invalidateQueries({ queryKey: ["unread-notifications-count"] });
          queryClient.invalidateQueries({ queryKey: ["notifications"] });
        }
      });
  }, [conversationId, messages.length, queryClient]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  // Realtime subscription for messages, media attachments, & typing indicators
  useEffect(() => {
    let active = true;
    const supabase = getSupabaseClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;

    const setupChannel = async () => {
      const { data: sessData } = await supabase.auth.getSession();
      if (sessData.session?.access_token) {
        supabase.realtime.setAuth(sessData.session.access_token);
      }
      if (!active) return;

      channel = supabase
        .channel(`conv-thread-${conversationId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` },
          () => {
            queryClient.invalidateQueries({ queryKey: ["messages", conversationId] });
          }
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "media_attachments", filter: `conversation_id=eq.${conversationId}` },
          () => {
            queryClient.invalidateQueries({ queryKey: ["messages", conversationId] });
          }
        )
        .on("broadcast", { event: "new_message" }, (payload) => {
          if (payload.payload?.userId !== currentUserId) {
            queryClient.invalidateQueries({ queryKey: ["messages", conversationId] });
          }
        })
        .on("broadcast", { event: "typing" }, (payload) => {
          if (payload.payload?.userId !== currentUserId) {
            setRemoteTyping(true);
            if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
            typingTimeoutRef.current = window.setTimeout(() => setRemoteTyping(false), 2500);
          }
        })
        .subscribe();

      channelRef.current = channel;
    };

    setupChannel();

    return () => {
      active = false;
      channelRef.current = null;
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [conversationId, currentUserId, queryClient]);

  const sendTypingSignal = () => {
    channelRef.current?.send({
      type: "broadcast",
      event: "typing",
      payload: { userId: currentUserId },
    });
  };

  const sendTextMessage = async (bodyToSend: string, idempotencyKey?: string) => {
    const trimmed = bodyToSend.trim();
    if (!trimmed || trimmed.length > APP_LIMITS.MAX_TEXT_LENGTH || disabled) return;
    const key = idempotencyKey || crypto.randomUUID();
    setSending(true);
    try {
      const supabase = getSupabaseClient();
      const { error } = await supabase.from("messages").insert({
        conversation_id: conversationId,
        property_id: propertyId,
        sender_user_id: currentUserId,
        sender_role: senderRole,
        sender_display_name: senderDisplayName,
        message_type: "text",
        body: trimmed,
        client_idempotency_key: key,
      });
      if (error) throw error;
      setText("");
      localDb.drafts.delete(conversationId).catch(() => {});
      setFailedQueue((q) => q.filter((item) => item.key !== key));
      channelRef.current?.send({
        type: "broadcast",
        event: "new_message",
        payload: { userId: currentUserId },
      });
      queryClient.invalidateQueries({ queryKey: ["messages", conversationId] });
    } catch (err) {
      if (!idempotencyKey) {
        setFailedQueue((q) => [...q, { key, body: trimmed }]);
      }
      toast({
        title: "Message failed to send",
        description: err instanceof Error ? err.message : "Tap Retry below",
        variant: "destructive",
      });
    } finally {
      setSending(false);
    }
  };

  const handleReportMessage = async (msgId: string) => {
    const supabase = getSupabaseClient();
    await supabase.from("abuse_reports").insert({
      reporter_user_id: currentUserId,
      reporter_role: senderRole,
      property_id: propertyId,
      message_id: msgId,
      category: "harassment",
      description: "Reported inappropriate message inside conversation",
    });
    toast({ title: "Message reported to moderators", variant: "success" });
  };

  const handleDeleteMessage = async (msgId: string) => {
    const supabase = getSupabaseClient();
    await supabase.from("messages").update({ is_deleted: true, body: null }).eq("id", msgId);
    queryClient.invalidateQueries({ queryKey: ["messages", conversationId] });
  };

  return (
    <div className="flex w-full min-w-0 flex-col overflow-hidden rounded-xl border bg-card">
      <div className="max-h-[55vh] min-h-[240px] flex-1 space-y-3 overflow-y-auto p-3 sm:max-h-[420px] sm:p-4">
        {messages.length === 0 ? (
          <p className="py-8 text-center text-xs text-muted-foreground">No messages yet. Start the conversation below.</p>
        ) : (
          messages.map((m) => {
            const isMine = m.sender_user_id === currentUserId;
            return (
              <div key={m.id} className={`flex min-w-0 flex-col ${isMine ? "items-end" : "items-start"}`}>
                <div
                  className={`max-w-[90%] min-w-0 overflow-hidden rounded-2xl px-3.5 py-2 text-sm sm:max-w-[85%] ${
                    isMine ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
                  }`}
                >
                  <div className="mb-0.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] opacity-80">
                    <span className="truncate font-semibold">{m.sender_display_name}</span>
                    <span className="shrink-0">{formatRelativeTime(m.created_at)}</span>
                  </div>
                  {m.is_deleted ? (
                    <p className="italic opacity-75">Message deleted</p>
                  ) : (
                    <>
                      {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                      {m.media_attachments?.map((att) => (
                        <MediaAttachmentPlayer key={att.id} attachment={att} />
                      ))}
                    </>
                  )}
                </div>
                <div className="mt-0.5 flex items-center gap-2 text-[10px] text-muted-foreground">
                  {isMine && (
                    <span className="flex items-center gap-0.5">
                      <CheckCheck className="h-3 w-3" /> Sent
                    </span>
                  )}
                  {!isMine && !m.is_deleted && (
                    <button type="button" onClick={() => handleReportMessage(m.id)} className="hover:text-destructive" title="Report">
                      <Flag className="h-3 w-3" />
                    </button>
                  )}
                  {senderRole === "member" && !m.is_deleted && (
                    <button type="button" onClick={() => handleDeleteMessage(m.id)} className="hover:text-destructive" title="Delete">
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}

        {failedQueue.map((item) => (
          <div key={item.key} className="flex items-center justify-end gap-2 text-xs text-destructive">
            <span>Failed: "{item.body}"</span>
            <Button size="sm" variant="outline" onClick={() => sendTextMessage(item.body, item.key)}>
              <RotateCcw className="h-3 w-3" /> Retry
            </Button>
          </div>
        ))}

        {remoteTyping && <p className="text-xs italic text-muted-foreground">Typing...</p>}
        <div ref={endRef} />
      </div>

      {/* Quick Replies for Homeowner/Member */}
      {senderRole === "member" && !disabled && (
        <div className="flex gap-1.5 overflow-x-auto border-t bg-muted/20 px-3 py-2">
          {DEFAULT_QUICK_REPLIES.map((qr) => (
            <button
              key={qr}
              type="button"
              onClick={() => sendTextMessage(qr)}
              className="shrink-0 rounded-full border bg-background px-3 py-1 text-xs hover:bg-accent"
            >
              {qr}
            </button>
          ))}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendTextMessage(text);
        }}
        className="border-t p-3"
      >
        {showEmojis && (
          <div className="mb-2 flex flex-wrap gap-2">
            {QUICK_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => setText((t) => t + em)}
                className="rounded border px-2 py-1 text-base hover:bg-muted"
              >
                {em}
              </button>
            ))}
          </div>
        )}
        <div className="flex min-w-0 items-end gap-1.5 sm:gap-2">
          <Button type="button" size="icon" variant="ghost" className="shrink-0" onClick={() => setShowEmojis((s) => !s)} aria-label="Insert emoji">
            <Smile className="h-4 w-4" />
          </Button>
          <Textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              sendTypingSignal();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendTextMessage(text);
              }
            }}
            placeholder={disabled ? "Conversation closed" : "Write a message... (Shift+Enter for new line)"}
            disabled={disabled || sending}
            maxLength={APP_LIMITS.MAX_TEXT_LENGTH}
            className="min-h-[44px] max-h-32 min-w-0 flex-1 resize-none"
          />
          <Button type="submit" className="shrink-0" disabled={disabled || sending || !text.trim()}>
            <Send className="h-4 w-4" />
          </Button>
        </div>
        <p className="mt-1 text-right text-[10px] text-muted-foreground">
          {text.length} / {APP_LIMITS.MAX_TEXT_LENGTH}
        </p>
      </form>
    </div>
  );
}
