"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { UserPlus } from "lucide-react";
import {
  addContact, assignContact, deleteContact, deleteMessage, getChatCampaigns, getChats, getClientsDropdown, getMessages,
  getTemplates, markChatUnread, markMessagesAsRead, newRequestKey, pinChat, sendMedia, sendMessage,
} from "../lib/api";
import { getSocket } from "../lib/socket";
import { getUser, getWorkspaceId, isMasterUser, isMessageForWorkspace } from "../lib/session";
import { useToast } from "../components/ToastProvider";
import BrandLogo from "../components/BrandLogo";
import ChatList from "./components/ChatList";
import ChatWindow from "./components/ChatWindow";
import NewChatModal from "./components/NewChatModal";
import DeleteDialog from "../components/DeleteDialog";
import { DAY_MS, displayName, mergeMessage, sameMessage, sortChats } from "./lib";
import "./chat.css";

const LIST_PAGE = 40;
const THREAD_PAGE = 60;
const EMPTY = { messages: [], window: null, hasMore: false, loading: true, error: "" };
const isPhone = () => window.innerWidth <= 768;
const errorText = (err, fallback) => err.response?.data?.error || fallback;

export default function ChatPage() {
  const { showSuccess, showError } = useToast();
  const [view, setView] = useState(null); // { campaign, filter, scope, client }
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [chats, setChats] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [listState, setListState] = useState("loading"); // loading, ready, more, error
  const [campaigns, setCampaigns] = useState([]);
  const [clients, setClients] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [selected, setSelected] = useState(null);
  const [thread, setThread] = useState(EMPTY);
  const [showNew, setShowNew] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [master, setMaster] = useState(false); // master admin looking at all clients
  const [listHidden, setListHidden] = useState(false); // computers only: more room for the open chat
  useEffect(() => setListHidden(localStorage.getItem("chat_list_hidden") === "1"), []);
  const toggleList = useCallback(
    () =>
      setListHidden((hidden) => {
        localStorage.setItem("chat_list_hidden", hidden ? "0" : "1");
        return !hidden;
      }),
    []
  );

  const chatsRef = useRef([]);
  const threads = useRef(new Map());
  const openId = useRef(null);
  const listRequest = useRef(0);
  const queues = useRef(new Map());
  const pushed = useRef(false);
  const autoOpen = useRef(false);

  const commitChats = useCallback((fn) => {
    const next = fn(chatsRef.current);
    if (next === chatsRef.current) return;
    chatsRef.current = next;
    setChats(next);
  }, []);

  const patchChat = useCallback(
    (id, patch) =>
      commitChats((prev) => {
        const i = prev.findIndex((c) => String(c.id) === String(id));
        if (i === -1) return prev;
        const next = prev.slice();
        next[i] = { ...prev[i], ...(typeof patch === "function" ? patch(prev[i]) : patch) };
        return sortChats(next);
      }),
    [commitChats]
  );

  const updateThread = useCallback((id, fn) => {
    const next = fn(threads.current.get(String(id)) || EMPTY);
    threads.current.set(String(id), next);
    if (openId.current === String(id)) setThread(next);
  }, []);

  // ---- chat list
  const params = useMemo(() => {
    if (!view) return null;
    const p = { limit: LIST_PAGE, filter: view.filter };
    if (view.campaign) p.campaign_id = view.campaign;
    if (search) p.q = search;
    if (view.scope !== "all") p.scope = view.scope;
    if (view.client !== "all") p.client_id = view.client;
    return p;
  }, [view, search]);

  useEffect(() => {
    const t = setTimeout(() => setSearch(query.trim()), query ? 300 : 0);
    return () => clearTimeout(t);
  }, [query]);

  const loadChats = useCallback(async () => {
    if (!params) return;
    const request = ++listRequest.current;
    setListState("loading");
    try {
      const { data } = await getChats(params);
      if (request !== listRequest.current) return;
      commitChats(() => data.chats);
      setHasMore(data.has_more);
      setListState("ready");
    } catch (err) {
      if (request === listRequest.current) setListState("error");
    }
  }, [params, commitChats]);

  useEffect(() => {
    loadChats();
  }, [loadChats]);

  const loadMore = useCallback(async () => {
    if (!params || listState !== "ready" || !hasMore) return;
    const request = listRequest.current;
    setListState("more");
    try {
      const { data } = await getChats({ ...params, offset: chatsRef.current.length });
      if (request !== listRequest.current) return;
      commitChats((prev) => {
        const known = new Set(prev.map((c) => c.id));
        return [...prev, ...data.chats.filter((c) => !known.has(c.id))];
      });
      setHasMore(data.has_more);
      setListState("ready");
    } catch {
      if (request === listRequest.current) setListState("ready");
    }
  }, [params, listState, hasMore, commitChats]);

  /** Brings the top of the list up to date without touching what is already scrolled in. */
  const refreshTop = useCallback(async () => {
    if (!params) return;
    const request = listRequest.current;
    try {
      const { data } = await getChats(params);
      if (request !== listRequest.current) return;
      commitChats((prev) => {
        const fresh = new Set(data.chats.map((c) => c.id));
        return sortChats([...data.chats, ...prev.filter((c) => !fresh.has(c.id))]);
      });
      if (chatsRef.current.length <= data.chats.length) setHasMore(data.has_more);
    } catch {}
  }, [params, commitChats]);

  const loadCampaigns = useCallback(() => {
    getChatCampaigns().then((res) => setCampaigns(res.data || [])).catch(() => {});
  }, []);

  // ---- address bar: links open the right chats, and Back closes a chat on a phone
  const viewRef = useRef(view);
  viewRef.current = view;
  const writeUrl = useCallback((contactId, push) => {
    const v = viewRef.current;
    const p = new URLSearchParams();
    if (v?.campaign) p.set("campaign", v.campaign);
    if (v && v.filter !== "all") p.set("filter", v.filter);
    if (contactId) p.set("contact", contactId);
    const url = `/chat${p.size ? `?${p}` : ""}`;
    window.history[push ? "pushState" : "replaceState"](null, "", url);
  }, []);

  // ---- one chat
  const markRead = useCallback(
    (id) => {
      patchChat(id, { unread_count: 0 });
      markMessagesAsRead(id).catch(() => {});
    },
    [patchChat]
  );

  const loading = useRef(new Map()); // chat id -> when its request left
  const loadThread = useCallback(
    async (id) => {
      loading.current.set(String(id), Date.now());
      try {
        const { data } = await getMessages(id, THREAD_PAGE);
        updateThread(id, (prev) => {
          const first = data.messages[0]?.timestamp;
          const older = first ? prev.messages.filter((m) => m.timestamp && new Date(m.timestamp) < new Date(first) && !data.messages.some((d) => sameMessage(d, m))) : [];
          const waiting = prev.messages.filter((m) => String(m.id).startsWith("tmp-") && !data.messages.some((d) => sameMessage(d, m)));
          return {
            messages: [...older, ...data.messages, ...waiting],
            window: data.window,
            webSenders: data.web_senders || [],
            replySenderId: data.reply_sender_id || null,
            hasMore: older.length ? prev.hasMore : data.messages.length === THREAD_PAGE,
            loading: false,
            error: "",
          };
        });
      } catch (err) {
        updateThread(id, (prev) => ({ ...prev, loading: false, error: prev.messages.length ? "" : errorText(err, "Could not load this chat.") }));
        loading.current.delete(String(id));
      }
    },
    [updateThread]
  );
  const justAsked = (id) => Date.now() - (loading.current.get(String(id)) || 0) < 4000;

  /** Pointing at a chat already fetches it, so it is usually there when you click. */
  const warmUp = useCallback(
    (id) => {
      if (!threads.current.has(String(id)) && !justAsked(id)) loadThread(id);
    },
    [loadThread]
  );

  const loadOlder = useCallback(
    async (limit = THREAD_PAGE) => {
      const id = openId.current;
      const current = threads.current.get(id);
      if (!current?.hasMore) return;
      const offset = current.messages.filter((m) => !String(m.id).startsWith("tmp-")).length;
      const { data } = await getMessages(id, limit, offset);
      updateThread(id, (prev) => ({
        ...prev,
        messages: [...data.messages.filter((m) => !prev.messages.some((p) => sameMessage(p, m))), ...prev.messages],
        hasMore: data.messages.length === limit,
      }));
    },
    [updateThread]
  );

  const openChat = useCallback(
    (contact, { fromUrl = false } = {}) => {
      const id = String(contact.id);
      const wasOpen = !!openId.current;
      openId.current = id;
      setSelected(contact);
      const cached = threads.current.get(id);
      setThread(cached || EMPTY); // a chat you already opened shows at once
      if (!justAsked(id)) loadThread(id);
      if (contact.unread_count === undefined || Number(contact.unread_count) > 0) markRead(id);
      if (!fromUrl) {
        const push = isPhone() && !wasOpen;
        if (push) pushed.current = true;
        writeUrl(id, push);
      }
    },
    [loadThread, markRead, writeUrl]
  );

  const clearOpen = useCallback(() => {
    openId.current = null;
    pushed.current = false;
    setSelected(null);
  }, []);

  const closeChat = useCallback(() => {
    if (pushed.current) window.history.back();
    else {
      clearOpen();
      writeUrl(null);
    }
  }, [clearOpen, writeUrl]);

  const openById = useCallback(
    async (id, options) => {
      const known = chatsRef.current.find((c) => String(c.id) === String(id));
      if (known) return openChat(known, options);
      try {
        const { data } = await getChats({ contact_id: id });
        if (data.chats[0]) openChat(data.chats[0], options);
      } catch {}
    },
    [openChat]
  );

  // ---- first load
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const campaign = p.get("campaign");
    const contact = p.get("contact") || p.get("contactId");
    const filter = p.get("filter");
    setMaster(isMasterUser() && !getWorkspaceId());
    setView({ campaign: campaign || null, filter: ["unread", "open", "replied"].includes(filter) ? filter : "all", scope: "all", client: "all" });
    if (contact) openById(contact, { fromUrl: true });
    else autoOpen.current = !!campaign && !isPhone();
    loadCampaigns();
    if (isMasterUser() && !getWorkspaceId()) {
      getClientsDropdown().then((res) => setClients((res.data?.clients || []).filter((c) => !isMasterUser(c)))).catch(() => {});
    }
    // Runs once: later changes come from clicks, not from the address bar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A master admin looking at every client needs the templates of the client whose chat is open
  const owner = master ? selected?.user_id || "" : "";
  const templatesOf = useRef(new Map());
  useEffect(() => {
    let current = true;
    const saved = templatesOf.current.get(owner);
    if (saved) setTemplates(saved.list);
    if (saved && Date.now() - saved.at < 5 * 60 * 1000) return;
    getTemplates(undefined, owner)
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : [];
        templatesOf.current.set(owner, { list, at: Date.now() });
        if (current) setTemplates(list);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [owner]);

  useEffect(() => {
    if (autoOpen.current && listState === "ready") {
      autoOpen.current = false;
      if (chats[0] && !openId.current) openChat(chats[0]);
    }
  }, [listState, chats, openChat]);

  useEffect(() => {
    const onPop = () => {
      const id = new URLSearchParams(window.location.search).get("contact");
      if (!id) clearOpen();
      else if (id !== openId.current) openById(id, { fromUrl: true });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [clearOpen, openById]);

  const changeView = useCallback(
    (patch) => {
      const next = { ...viewRef.current, ...patch };
      viewRef.current = next;
      setView(next);
      if (!pushed.current) writeUrl(openId.current);
    },
    [writeUrl]
  );

  // ---- live updates. Events are collected and drawn together, so a campaign sending
  // hundreds of messages does not redraw the screen hundreds of times.
  const live = useRef({});
  live.current = { refreshTop, loadThread, markRead, loadCampaigns, patchChat, updateThread, commitChats };

  useEffect(() => {
    const socket = getSocket();
    let incoming = [];
    let flushTimer = null;
    let topTimer = null;
    let campaignTimer = null;
    const visible = () => document.visibilityState === "visible";
    const refreshSoon = () => {
      topTimer = topTimer || setTimeout(() => { topTimer = null; live.current.refreshTop(); }, 1200);
    };

    const flush = () => {
      flushTimer = null;
      const batch = incoming;
      incoming = [];
      const byChat = new Map();
      batch.forEach((m) => byChat.set(String(m.contact_id), [...(byChat.get(String(m.contact_id)) || []), m]));

      let missing = false;
      live.current.commitChats((prev) => {
        const next = prev.slice();
        byChat.forEach((messages, id) => {
          const i = next.findIndex((c) => String(c.id) === id);
          if (i === -1) return void (missing = true);
          const last = messages.at(-1);
          const inbound = messages.filter((m) => m.direction === "inbound");
          const reading = openId.current === id && visible();
          next[i] = {
            ...next[i],
            last_message: last.message_body,
            last_message_direction: last.direction,
            last_message_status: last.status,
            last_meta_message_id: last.meta_message_id,
            last_message_time: last.timestamp,
            ...(inbound.length ? { last_inbound_time: inbound.at(-1).timestamp, window_from: inbound.filter((m) => !String(m.sender_phone_number_id || "").startsWith("web:")).at(-1)?.timestamp || next[i].window_from } : {}),
            unread_count: reading ? 0 : Number(next[i].unread_count || 0) + inbound.length,
          };
        });
        return sortChats(next);
      });
      if (missing) refreshSoon();

      byChat.forEach((messages, id) => {
        if (!threads.current.has(id)) return;
        live.current.updateThread(id, (t) => {
          // Only a message to an official number opens the 24-hour window
          const lastIn = messages.filter((m) => m.direction === "inbound" && !String(m.sender_phone_number_id).startsWith("web:")).at(-1);
          const lastSender = messages.filter((m) => m.sender_phone_number_id).at(-1)?.sender_phone_number_id;
          return {
            ...t,
            replySenderId: lastSender ? (lastSender.startsWith("web:") ? lastSender.slice(4) : null) : t.replySenderId,
            messages: messages.reduce(mergeMessage, t.messages),
            window: lastIn
              ? { open: true, last_inbound_at: lastIn.timestamp, expires_at: new Date(new Date(lastIn.timestamp).getTime() + DAY_MS).toISOString() }
              : t.window,
          };
        });
        if (openId.current === id && visible() && messages.some((m) => m.direction === "inbound")) live.current.markRead(id);
      });
    };

    const onMessage = (msg) => {
      if (!isMessageForWorkspace(msg)) return;
      incoming.push(msg);
      flushTimer = flushTimer || setTimeout(flush, 120);
      if (msg.direction === "inbound") {
        campaignTimer = campaignTimer || setTimeout(() => { campaignTimer = null; live.current.loadCampaigns(); }, 4000);
      }
    };
    const onStatus = (data) => {
      const id = String(data.contact_id);
      const t = threads.current.get(id);
      if (t?.messages.some((m) => m.meta_message_id === data.meta_message_id)) {
        live.current.updateThread(id, (prev) => ({
          ...prev,
          messages: prev.messages.map((m) =>
            m.meta_message_id === data.meta_message_id ? { ...m, status: data.status, error_message: data.error_message || m.error_message } : m
          ),
        }));
      }
      const row = chatsRef.current.find((c) => String(c.id) === id);
      if (row && row.last_meta_message_id === data.meta_message_id) live.current.patchChat(id, { last_message_status: data.status });
    };
    const onDeleted = (data) => {
      threads.current.forEach((t, id) => {
        if (t.messages.some((m) => String(m.id) === String(data.id))) {
          live.current.updateThread(id, (prev) => ({ ...prev, messages: prev.messages.filter((m) => String(m.id) !== String(data.id)) }));
        }
      });
      refreshSoon();
    };
    const onRead = (data) => live.current.patchChat(data.contact_id, { unread_count: data.unread_count });
    // After a lost connection or a sleeping phone, fetch what was missed
    const catchUp = () => {
      refreshSoon();
      if (openId.current) {
        live.current.loadThread(openId.current);
        if (visible()) live.current.markRead(openId.current);
      }
    };

    socket.on("new_message", onMessage);
    socket.on("message_status", onStatus);
    socket.on("message_deleted", onDeleted);
    socket.on("chat_read", onRead);
    socket.io.on("reconnect", catchUp);
    window.addEventListener("app:resumed", catchUp);
    return () => {
      socket.off("new_message", onMessage);
      socket.off("message_status", onStatus);
      socket.off("message_deleted", onDeleted);
      socket.off("chat_read", onRead);
      socket.io.off("reconnect", catchUp);
      window.removeEventListener("app:resumed", catchUp);
      [flushTimer, topTimer, campaignTimer].forEach(clearTimeout);
    };
  }, []);

  // ---- sending: the message shows at once and goes out in the order it was typed
  const dispatch = useCallback(
    (contact, message, send) => {
      const id = String(contact.id);
      const ref = message.client_ref;
      updateThread(id, (t) => ({ ...t, messages: [...t.messages.filter((m) => m.client_ref !== ref), message] }));
      patchChat(id, {
        last_message: message.message_body, last_message_direction: "outbound", last_message_status: "sending",
        last_meta_message_id: null, last_message_time: message.timestamp,
      });
      const run = async () => {
        try {
          const { data } = await send();
          updateThread(id, (t) => ({ ...t, messages: mergeMessage(t.messages, { ...data, client_ref: ref }) }));
          patchChat(id, (c) => (c.last_message_status === "sending" ? { last_message_status: "sent", last_meta_message_id: data.meta_message_id } : {}));
        } catch (err) {
          const closed = err.response?.data?.window_closed;
          const reason = err.response?.data?.details || errorText(err, "WhatsApp did not accept this message.");
          updateThread(id, (t) => ({
            ...t,
            window: closed ? { ...t.window, open: false } : t.window,
            messages: t.messages.map((m) => (m.client_ref === ref && !m.meta_message_id ? { ...m, status: "failed", error_message: reason } : m)),
          }));
          patchChat(id, (c) => (c.last_message_status === "sending" ? { last_message_status: "failed" } : {}));
        }
      };
      const queue = (queues.current.get(id) || Promise.resolve()).then(run);
      queues.current.set(id, queue);
    },
    [updateThread, patchChat]
  );

  const handleSend = useCallback(
    (contact, { text = "", file = null, quote = null, channelId = null, ref = newRequestKey() }) => {
      const options = { replyTo: quote?.id, clientRef: ref, channelId };
      const kind = file ? (["image", "video", "audio"].find((k) => file.type.startsWith(`${k}/`)) || "document") : null;
      dispatch(
        contact,
        {
          id: `tmp-${ref}`,
          client_ref: ref,
          contact_id: contact.id,
          direction: "outbound",
          message_body: text || (kind ? `[${kind[0].toUpperCase()}${kind.slice(1)}]` : ""),
          reply_to_meta_id: quote?.meta_message_id || null,
          status: "sending",
          timestamp: new Date().toISOString(),
          retry: { text, file, quote, channelId },
          ...(file ? { local_url: URL.createObjectURL(file), local_kind: kind, local_name: file.name } : {}),
        },
        () => (file ? sendMedia(contact.id, file, { ...options, caption: text }) : sendMessage(contact.id, text, options))
      );
    },
    [dispatch]
  );

  const handleRetry = useCallback(
    (message) => {
      if (selected && message.retry) handleSend(selected, { ...message.retry, ref: message.client_ref });
    },
    [selected, handleSend]
  );

  const handleTemplateSent = useCallback(
    (saved) => {
      updateThread(saved.contact_id, (t) => ({ ...t, messages: mergeMessage(t.messages, saved) }));
    },
    [updateThread]
  );

  // ---- actions on a chat
  const handlePin = useCallback(
    async (chat) => {
      patchChat(chat.id, { pinned: !chat.pinned });
      try {
        await pinChat(chat.id, !chat.pinned);
      } catch (err) {
        patchChat(chat.id, { pinned: chat.pinned });
        showError(errorText(err, "Could not change the pin."));
      }
    },
    [patchChat, showError]
  );

  const handleUnread = useCallback(
    async (chat) => {
      try {
        await markChatUnread(chat.id);
        if (openId.current === String(chat.id)) closeChat();
        patchChat(chat.id, { unread_count: 1 });
      } catch (err) {
        showError(errorText(err, "Could not mark this chat as unread."));
      }
    },
    [patchChat, showError, closeChat]
  );

  const handleAssign = useCallback(
    async (chat, userId) => {
      try {
        const { data } = await assignContact(chat.id, userId || null);
        const patch = { user_id: data.contact.user_id, client_owner_name: data.contact.client_owner_name };
        patchChat(chat.id, patch);
        setSelected((prev) => (prev?.id === chat.id ? { ...prev, ...patch } : prev));
        showSuccess(data.message);
      } catch (err) {
        showError(errorText(err, "Could not assign this contact."));
      }
    },
    [patchChat, showSuccess, showError]
  );

  const handleDeleteContact = useCallback(
    (chat) =>
      setConfirm({
        title: `Delete ${displayName(chat)}?`,
        text: "The contact and the whole conversation are removed from your workspace, and from every list.",
        action: "Delete contact",
        backup: { type: "contact", id: chat.id, name: displayName(chat) },
        run: async () => {
          await deleteContact(chat.id);
          commitChats((prev) => prev.filter((c) => c.id !== chat.id));
          threads.current.delete(String(chat.id));
          if (openId.current === String(chat.id)) closeChat();
          showSuccess("Contact deleted.");
        },
      }),
    [commitChats, closeChat, showSuccess]
  );

  const handleDeleteMessage = useCallback(
    (message) => {
      const drop = () =>
        updateThread(message.contact_id, (t) => ({ ...t, messages: t.messages.filter((m) => m !== message && String(m.id) !== String(message.id)) }));
      if (String(message.id).startsWith("tmp-")) return drop();
      setConfirm({
        title: "Delete this message?",
        text: "It is removed from this app only. The customer can still see it on WhatsApp.",
        action: "Delete message",
        run: async () => {
          await deleteMessage(message.id);
          drop();
          refreshTop();
        },
      });
    },
    [updateThread, refreshTop]
  );

  const handleNewChat = async ({ phone, name }) => {
    const { data } = await addContact({ phone_number: phone, name: name || undefined });
    const contact = { unread_count: 0, ...data.contact };
    commitChats((prev) => (prev.some((c) => c.id === contact.id) ? prev : [contact, ...prev]));
    setShowNew(false);
    openById(contact.id);
  };

  const handleContactSaved = useCallback(
    (contact) => {
      const patch = { name: contact.name, city: contact.city };
      patchChat(contact.id, patch);
      setSelected((prev) => (prev?.id === contact.id ? { ...prev, ...patch } : prev));
    },
    [patchChat]
  );

  const pickCampaign = useCallback((id) => changeView({ campaign: id, filter: id ? "replied" : "all" }), [changeView]);
  const current = selected && { ...selected, ...(chats.find((c) => c.id === selected.id) || {}) };
  const readOnly = ["teacher", "viewer"].includes(getUser()?.role);

  return (
    <div className={`ch ${selected ? "has-open" : ""} ${selected && listHidden ? "list-hidden" : ""}`}>
      <ChatList
        view={view}
        onView={changeView}
        query={query}
        onQuery={setQuery}
        chats={chats}
        state={listState}
        hasMore={hasMore}
        onMore={loadMore}
        onReload={loadChats}
        openId={selected?.id}
        onOpen={openChat}
        onPoint={warmUp}
        onPin={handlePin}
        onUnread={handleUnread}
        onRead={markRead}
        onNew={() => setShowNew(true)}
        campaigns={campaigns}
        onCampaign={pickCampaign}
        master={master}
        clients={clients}
      />

      {current ? (
        <ChatWindow
          key={current.id}
          contact={current}
          thread={thread}
          templates={templates}
          readOnly={readOnly}
          master={master}
          clients={clients}
          onBack={closeChat}
          listHidden={listHidden}
          onToggleList={toggleList}
          onOlder={loadOlder}
          onReload={loadThread}
          onSend={handleSend}
          onRetry={handleRetry}
          onTemplateSent={handleTemplateSent}
          onDeleteMessage={handleDeleteMessage}
          onDeleteContact={handleDeleteContact}
          onPin={handlePin}
          onUnread={handleUnread}
          onAssign={handleAssign}
          onContactSaved={handleContactSaved}
          onCampaign={pickCampaign}
        />
      ) : (
        <section className="ch-window ch-blank">
          <BrandLogo size={84} />
          <h2>Pick a chat to read it</h2>
          <p>New messages appear on the left by themselves. To see one campaign&apos;s replies, choose it at the top of the list.</p>
          <button type="button" className="btn-primary" onClick={() => setShowNew(true)}>
            <UserPlus size={18} /> Message a new number
          </button>
        </section>
      )}

      {showNew && <NewChatModal onClose={() => setShowNew(false)} onStart={handleNewChat} />}
      {confirm && <DeleteDialog {...confirm} onClose={() => setConfirm(null)} />}
    </div>
  );
}
