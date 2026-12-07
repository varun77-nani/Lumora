import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Role } from "@lumora/shared-types";
import { useAppSelector } from "../app/hooks";
import { apiRequest } from "../lib/api";
import { getSocket } from "../lib/socket";

interface Participant { _id: string; name: string; role: Role }
interface Conversation { _id: string; title?: string; participants: Participant[]; lastMessageAt?: string }
interface ChatAttachment { _id: string; originalName: string; mimeType: string; sizeBytes: number }
interface ChatMessage {
  _id: string;
  senderId: string;
  content: string;
  createdAt: string;
  attachments?: ChatAttachment[];
}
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
  const [recipientIds, setRecipientIds] = useState<string[]>([]);
  const [groupTitle, setGroupTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [creationError, setCreationError] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [typingName, setTypingName] = useState("");
  const [presentUsers, setPresentUsers] = useState<Record<string, string>>({});
  const fileInput = useRef<HTMLInputElement>(null);

  const conversations = useQuery({
    queryKey: ["conversations"],
    queryFn: () => apiRequest<Conversation[]>("/conversations"),
  });
  const contacts = useQuery({
    queryKey: ["chat-contacts", user?.role],
    enabled: Boolean(user),
    queryFn: () => apiRequest<Participant[]>("/conversations/contacts"),
  });
  const messages = useQuery({
    queryKey: ["conversation-messages", selectedId],
    enabled: Boolean(selectedId),
    queryFn: () => apiRequest<ChatMessage[]>(`/conversations/${selectedId}/messages`),
  });

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const refreshConversations = () => {
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      if (selectedId) {
        socket.emit("chat:join", { conversationId: selectedId });
        void queryClient.invalidateQueries({ queryKey: ["conversation-messages", selectedId] });
      }
    };
    if (selectedId) socket.emit("chat:join", { conversationId: selectedId });
    const onMessage = (event: { conversationId: string }) => {
      if (event.conversationId === selectedId) {
        void queryClient.invalidateQueries({ queryKey: ["conversation-messages", selectedId] });
      }
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
    };
    const onError = (event: { message?: string }) => setError(event.message ?? "Message could not be sent.");
    const onTyping = (event: { conversationId: string; userId: string; name: string; isTyping: boolean }) => {
      if (event.conversationId !== selectedId || event.userId === user?.id) return;
      setTypingName(event.isTyping ? event.name : "");
    };
    const onPresence = (event: { conversationId: string; userId: string; name: string; status: "online" | "offline" }) => {
      if (event.conversationId !== selectedId || event.userId === user?.id) return;
      setPresentUsers((current) => {
        const next = { ...current };
        if (event.status === "online") next[event.userId] = event.name;
        else delete next[event.userId];
        return next;
      });
    };
    socket.on("message:new", onMessage);
    socket.on("conversation:new", refreshConversations);
    socket.on("connect", refreshConversations);
    socket.on("chat:error", onError);
    socket.on("chat:typing", onTyping);
    socket.on("chat:presence", onPresence);
    return () => {
      socket.off("message:new", onMessage);
      socket.off("conversation:new", refreshConversations);
      socket.off("connect", refreshConversations);
      socket.off("chat:error", onError);
      socket.off("chat:typing", onTyping);
      socket.off("chat:presence", onPresence);
    };
  }, [selectedId, queryClient, user]);

  const uniquePeers = contacts.data ?? [];

  async function startConversation() {
    if (!recipientIds.length || creating) return;
    setCreationError("");
    setCreating(true);
    try {
      const conversation = await apiRequest<Conversation>("/conversations", {
        method: "POST",
        body: JSON.stringify({
          participantIds: recipientIds,
          ...(recipientIds.length > 1 && groupTitle.trim() ? { title: groupTitle.trim() } : {}),
        }),
      });
      setSelectedId(conversation._id);
      setRecipientIds([]);
      setGroupTitle("");
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
    } catch (reason) {
      setCreationError(reason instanceof Error ? reason.message : "Could not start conversation.");
    } finally {
      setCreating(false);
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedId || (!message.trim() && !selectedFile) || uploading) return;
    setError("");
    const socket = getSocket();
    if (socket?.connected) {
      socket.emit("chat:typing", { conversationId: selectedId, isTyping: false });
    }
    if (selectedFile) {
      setUploading(true);
      try {
        const formData = new FormData();
        formData.append("file", selectedFile);
        formData.append("content", message.trim());
        await apiRequest(`/conversations/${selectedId}/messages/attachments`, {
          method: "POST",
          body: formData,
        });
        setMessage("");
        setSelectedFile(null);
        if (fileInput.current) fileInput.current.value = "";
        await queryClient.invalidateQueries({ queryKey: ["conversation-messages", selectedId] });
        await queryClient.invalidateQueries({ queryKey: ["conversations"] });
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not upload the attachment.");
      } finally {
        setUploading(false);
      }
      return;
    }

    const content = message.trim();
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

  async function downloadAttachment(messageId: string, attachmentId: string) {
    setError("");
    const downloadWindow = window.open("about:blank", "_blank");
    try {
      const result = await apiRequest<{ url: string }>(
        `/conversations/${selectedId}/messages/${messageId}/attachments/${attachmentId}/download`,
      );
      if (downloadWindow) {
        downloadWindow.opener = null;
        downloadWindow.location.href = result.url;
      } else {
        window.location.assign(result.url);
      }
    } catch (reason) {
      downloadWindow?.close();
      setError(reason instanceof Error ? reason.message : "Could not download the attachment.");
    }
  }

  function chooseFile(file: File | undefined) {
    if (!file) return;
    const allowedTypes = [
      "application/pdf",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];
    if (!allowedTypes.includes(file.type)) {
      setSelectedFile(null);
      setError("Choose a PDF or DOCX file.");
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setSelectedFile(null);
      setError("Chat files must be 10 MB or smaller.");
      if (fileInput.current) fileInput.current.value = "";
      return;
    }
    setError("");
    setSelectedFile(file);
  }

  const activeConversation = conversations.data?.find((item) => item._id === selectedId);

  return (
    <section className="page-section">
      <p className="eyebrow">REAL-TIME MESSAGING</p>
      <h1>Chat</h1>
      <div className="chat-layout">
        <aside className="surface-card chat-list">
          <div className="chat-start">
            <fieldset className="chat-contacts" disabled={creating}>
              <legend>Start a conversation</legend>
              <p className="muted">Choose up to 9 contacts. Every pair in a group must have an eligible relationship.</p>
              {uniquePeers.map((contact) => (
                <label key={contact._id} className="chat-contact">
                  <input type="checkbox" checked={recipientIds.includes(contact._id)}
                    disabled={recipientIds.length >= 9 && !recipientIds.includes(contact._id)}
                    onChange={(event) => {
                      setRecipientIds((ids) => event.target.checked
                        ? [...ids, contact._id] : ids.filter((id) => id !== contact._id));
                      setCreationError("");
                    }} />
                  <span>{contact.name} <small>({contact.role})</small></span>
                </label>
              ))}
            </fieldset>
            {recipientIds.length > 1 && (
              <>
                <label htmlFor="chat-group-title">Group name (optional)</label>
                <input id="chat-group-title" value={groupTitle} maxLength={120}
                  disabled={creating} onChange={(event) => setGroupTitle(event.target.value)} />
              </>
            )}
            <button type="button" className="button button-secondary" disabled={!recipientIds.length || creating} onClick={() => void startConversation()}>
              {creating ? "Starting…" : recipientIds.length > 1 ? "Start group chat" : "Start chat"}
            </button>
            {creationError && <p className="error-message" role="alert">{creationError}</p>}
            {contacts.isLoading && <p className="muted">Loading contacts…</p>}
            {contacts.isError && <p className="error-message">Could not load chat contacts.</p>}
            {!contacts.isLoading && !contacts.isError && uniquePeers.length === 0 && (
              <p className="muted">No eligible contacts yet. Chat becomes available when you have an application or active allocation.</p>
            )}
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
              <div className="chat-panel-heading">
                <h2>{activeConversation?.title || activeConversation?.participants.filter((participant) => participant._id !== user?.id).map((participant) => participant.name).join(", ") || "Conversation"}</h2>
              </div>
              <div className="message-list">
                {messages.isLoading && <p className="muted">Loading messages…</p>}
                {messages.data?.map((item) => (
                  <article className={item.senderId === user?.id ? "message own-message" : "message"} key={item._id}>
                    <strong className="message-sender">
                      {item.senderId === user?.id
                        ? "You"
                        : activeConversation?.participants.find((participant) => participant._id === item.senderId)?.name ?? "Participant"}
                    </strong>
                    {item.content && <p>{item.content}</p>}
                    {item.attachments?.map((attachment) => (
                      <button
                        className="chat-attachment"
                        key={attachment._id}
                        type="button"
                        onClick={() => void downloadAttachment(item._id, attachment._id)}
                      >
                        <span>{attachment.originalName}</span>
                        <small>{(attachment.sizeBytes / (1024 * 1024)).toFixed(2)} MB · Download</small>
                      </button>
                    ))}
                    <time>{new Date(item.createdAt).toLocaleString()}</time>
                  </article>
                ))}
                {messages.data?.length === 0 && <p className="muted">No messages yet. Send the first one.</p>}
              </div>
              {(typingName || Object.keys(presentUsers).length > 0) && (
                <p className="chat-file-note">
                  {typingName ? `${typingName} is typing…` : `${Object.values(presentUsers).slice(0, 3).join(", ")} online`}
                </p>
              )}
              <form className="search-form chat-composer" onSubmit={sendMessage}>
                <label className="visually-hidden" htmlFor="chat-message">Message</label>
                <input
                  id="chat-message"
                  value={message}
                  onChange={(event) => {
                    setMessage(event.target.value);
                    const socket = getSocket();
                    if (socket?.connected) {
                      socket.emit("chat:typing", {
                        conversationId: selectedId,
                        isTyping: Boolean(event.target.value.trim()),
                      });
                    }
                  }}
                  maxLength={5000}
                  placeholder="Write a message"
                />
                <label className="button button-secondary chat-file-button" htmlFor="chat-file">Attach PDF/DOCX</label>
                <input
                  ref={fileInput}
                  className="visually-hidden"
                  id="chat-file"
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(event) => chooseFile(event.target.files?.[0])}
                />
                <button className="button button-primary" disabled={uploading || (!message.trim() && !selectedFile)}>
                  {uploading ? "Uploading…" : selectedFile ? "Send file" : "Send"}
                </button>
              </form>
              {selectedFile && (
                <p className="chat-file-selection">
                  Attached: {selectedFile.name}
                  <button type="button" className="button button-quiet" onClick={() => {
                    setSelectedFile(null);
                    if (fileInput.current) fileInput.current.value = "";
                  }}>Remove</button>
                </p>
              )}
              <p className="muted chat-file-note">Share one PDF or DOCX file, up to 10 MB.</p>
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
