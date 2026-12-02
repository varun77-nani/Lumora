import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Role } from "@lumora/shared-types";
import { useAppSelector } from "../app/hooks";
import { apiRequest } from "../lib/api";
import { getSocket } from "../lib/socket";

interface Participant { _id: string; name: string; role: Role }
interface Conversation { _id: string; title?: string; participants: Participant[]; lastMessageAt?: string }
interface ChatMessage { _id: string; senderId: string; content: string; createdAt: string }
interface AllocationContact { studentId?: Participant; mentorId?: Participant }
interface NotificationItem {
  _id: string;
  title: string;
  body: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export function ChatPage() {
  const { user } = useAppSelector((state) => state.auth);
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState("");
  const [recipientId, setRecipientId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const conversations = useQuery({
    queryKey: ["conversations"],
    queryFn: () => apiRequest<Conversation[]>("/conversations"),
  });
  const allocationPath = user?.role === "student"
    ? "/allocations/me"
    : user?.role === "mentor"
      ? "/allocations/mentor/me"
      : "/allocations/company/me";
  const contacts = useQuery({
    queryKey: ["chat-contacts", user?.role],
    enabled: user?.role !== "admin",
    queryFn: () => apiRequest<AllocationContact[]>(allocationPath),
  });
  const messages = useQuery({
    queryKey: ["conversation-messages", selectedId],
    enabled: Boolean(selectedId),
    queryFn: () => apiRequest<ChatMessage[]>(`/conversations/${selectedId}/messages`),
  });

  useEffect(() => {
    if (!selectedId) return;
    const socket = getSocket();
    if (!socket) return;
    socket.emit("chat:join", { conversationId: selectedId });
    const onMessage = (event: { conversationId: string }) => {
      if (event.conversationId === selectedId) {
        void queryClient.invalidateQueries({ queryKey: ["conversation-messages", selectedId] });
      }
    };
    const onError = (event: { message?: string }) => setError(event.message ?? "Message could not be sent.");
    socket.on("message:new", onMessage);
    socket.on("chat:error", onError);
    return () => {
      socket.off("message:new", onMessage);
      socket.off("chat:error", onError);
    };
  }, [selectedId, queryClient]);

  const peer = contacts.data?.map((allocation) =>
    user?.role === "student" ? allocation.mentorId : allocation.studentId,
  ).filter((item): item is Participant => Boolean(item)) ?? [];
  const uniquePeers = [...new Map(peer.map((item) => [item._id, item])).values()];

  async function startConversation() {
    setError("");
    try {
      const conversation = await apiRequest<Conversation>("/conversations", {
        method: "POST",
        body: JSON.stringify({ participantIds: [recipientId] }),
      });
      setSelectedId(conversation._id);
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start conversation.");
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedId || !message.trim()) return;
    setError("");
    const content = message.trim();
    const socket = getSocket();
    if (socket?.connected) {
      socket.emit("chat:send", { conversationId: selectedId, content });
      setMessage("");
      return;
    }
    try {
      await apiRequest(`/conversations/${selectedId}/messages`, {
        method: "POST",
        body: JSON.stringify({ content }),
      });
      setMessage("");
      await queryClient.invalidateQueries({ queryKey: ["conversation-messages", selectedId] });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Message could not be sent.");
    }
  }

  return (
    <section className="page-section">
      <p className="eyebrow">REAL-TIME MESSAGING</p>
      <h1>Chat</h1>
      <div className="chat-layout">
        <aside className="surface-card chat-list">
          <div className="chat-start">
            <label htmlFor="chat-recipient">Start a conversation</label>
            <select id="chat-recipient" value={recipientId} onChange={(event) => setRecipientId(event.target.value)}>
              <option value="">Choose a contact</option>
              {uniquePeers.map((contact) => <option value={contact._id} key={contact._id}>{contact.name}</option>)}
            </select>
            <button className="button button-secondary" disabled={!recipientId} onClick={() => void startConversation()}>Start chat</button>
          </div>
          <h2>Conversations</h2>
          {conversations.isLoading && <p className="muted">Loading…</p>}
          {conversations.data?.map((conversation) => {
            const title = conversation.title
              || conversation.participants.filter((participant) => participant._id !== user?.id).map((participant) => participant.name).join(", ");
            return (
              <button
                className={selectedId === conversation._id ? "conversation-link active" : "conversation-link"}
                key={conversation._id}
                onClick={() => setSelectedId(conversation._id)}
              >
                {title || "Conversation"}
              </button>
            );
          })}
          {conversations.isError && <p className="error-message">Could not load conversations.</p>}
        </aside>
        <div className="surface-card chat-panel">
          {!selectedId ? <p className="empty-state">Choose a conversation to view messages.</p> : (
            <>
              <div className="message-list">
                {messages.isLoading && <p className="muted">Loading messages…</p>}
                {messages.data?.map((item) => (
                  <article className={item.senderId === user?.id ? "message own-message" : "message"} key={item._id}>
                    <p>{item.content}</p>
                    <time>{new Date(item.createdAt).toLocaleString()}</time>
                  </article>
                ))}
                {messages.data?.length === 0 && <p className="muted">No messages yet. Send the first one.</p>}
              </div>
              <form className="search-form" onSubmit={sendMessage}>
                <label className="visually-hidden" htmlFor="chat-message">Message</label>
                <input id="chat-message" value={message} onChange={(event) => setMessage(event.target.value)} maxLength={5000} placeholder="Write a message" />
                <button className="button button-primary">Send</button>
              </form>
            </>
          )}
          {error && <p className="error-message" role="alert">{error}</p>}
        </div>
      </div>
    </section>
  );
}

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const notifications = useQuery({
    queryKey: ["notifications"],
    queryFn: () => apiRequest<NotificationItem[]>("/notifications"),
  });

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const onNotification = () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    };
    socket.on("notification:new", onNotification);
    return () => {
      socket.off("notification:new", onNotification);
    };
  }, [queryClient]);

  async function markRead(id: string) {
    await apiRequest(`/notifications/${id}/read`, { method: "PATCH" });
    await queryClient.invalidateQueries({ queryKey: ["notifications"] });
  }

  return (
    <section className="page-section">
      <p className="eyebrow">UPDATES</p>
      <h1>Notifications</h1>
      {notifications.isLoading && <p>Loading notifications…</p>}
      {notifications.isError && <p className="error-message">Could not load notifications.</p>}
      <div className="card-list">
        {notifications.data?.map((notification) => (
          <article className="surface-card notification-card" key={notification._id}>
            <div><p className="eyebrow">{notification.type}</p><h2>{notification.title}</h2><p>{notification.body}</p></div>
            {!notification.isRead && <button className="button button-quiet" onClick={() => void markRead(notification._id)}>Mark read</button>}
          </article>
        ))}
        {notifications.data?.length === 0 && <p className="empty-state">You are all caught up.</p>}
      </div>
    </section>
  );
}
