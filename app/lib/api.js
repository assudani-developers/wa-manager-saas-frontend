import axios from "axios";
import { clearSession } from "./session";
import { plainReason, requestReason } from "./errors";

const getBaseUrl = () => {
  return (process.env.NEXT_PUBLIC_API_URL || "https://wa-kapil.piyushassudani.in").replace(/\/+$/, "");
};

export const API_URL = getBaseUrl();

const api = axios.create({
  baseURL: API_URL,
  timeout: 120000, // 2 minutes timeout to comfortably support large video uploads and campaign dispatches
  headers: {
    "Content-Type": "application/json",
  },
});

// Automatically attach Bearer token and optional multi-tenant x-client-id to all outbound API requests
api.interceptors.request.use(
  (config) => {
    if (typeof window !== "undefined") {
      const token = localStorage.getItem("token");
      if (token && !config.headers.Authorization) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      const activeClientId = localStorage.getItem("active_client_id");
      if (activeClientId) {
        config.headers["x-client-id"] = activeClientId;
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// What each screen showed last. Opening it again shows that at once, while the fresh numbers load.
const seen = new Map();
const SEEN_LIMIT = 40;
const seenKey = (url, params) =>
  JSON.stringify([
    localStorage.getItem("token"),
    localStorage.getItem("active_client_id"),
    url,
    Object.entries(params || {}).filter(([, v]) => v !== undefined).sort(),
  ]);

/** The last answer to this same request in this tab, or null. */
export const lastSeen = (url, params) => (typeof window === "undefined" ? null : seen.get(seenKey(url, params)) || null);

/** GET that remembers its answer for `lastSeen`. */
export const load = async (url, params) => {
  const key = seenKey(url, params);
  const res = await api.get(url, { params });
  seen.delete(key);
  seen.set(key, res.data);
  if (seen.size > SEEN_LIMIT) seen.delete(seen.keys().next().value);
  return res;
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A short break in the internet should not show an error. Reading is repeated, and so is a send that carries
// a reference the server knows (`safeToRepeat`), because the server acts on that only once.
api.interceptors.response.use(undefined, async (error) => {
  const { config } = error;
  const broken = !error.response ? error.code === "ERR_NETWORK" : [502, 503, 504].includes(error.response.status);
  if (!broken || !config || (config.method !== "get" && !(config.safeToRepeat && !error.response)) || config.repeated || navigator.onLine === false) return Promise.reject(error);
  config.repeated = true;
  await wait(1000);
  return api.request(config);
});

// Every screen reads `err.response.data.error`, so a clear reason is always put there
api.interceptors.response.use(undefined, (error) => {
  if (axios.isCancel(error)) return Promise.reject(error);
  const reason = requestReason(error);
  if (!error.response) {
    error.noAnswer = true;
    error.response = { status: 0, data: {} };
  }
  const { data } = error.response;
  const known = data && typeof data === "object" && !(data instanceof Blob) ? data : {};
  if (reason) error.response.data = { ...known, error: reason, ...(known.details ? { details: plainReason(known.details) } : {}) };
  return Promise.reject(error);
});

// An expired or suspended login goes back to the sign-in page instead of showing empty screens
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && typeof window !== "undefined" && window.location.pathname !== "/login") {
      const reason = error.response.data?.error || "";
      clearSession();
      if (/suspend|inactive|disabled/i.test(reason)) sessionStorage.setItem("login_notice", reason);
      window.location.replace("/login");
    }
    return Promise.reject(error);
  }
);

/** One key per attempt: if the same request is sent twice, the server acts on it once. */
export const newRequestKey = () =>
  typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const normalizeMediaUrl = (url) => {
  if (!url || typeof url !== "string") return url;
  const cleanApiUrl = (API_URL || "https://wa-kapil.piyushassudani.in").replace(/\/+$/, "");
  if (url.startsWith("/uploads")) {
    return `${cleanApiUrl}${url}`;
  }
  if (url.includes("localhost:") || url.includes("127.0.0.1:")) {
    return url.replace(/http:\/\/(localhost|127\.0\.0\.1):\d+/, cleanApiUrl);
  }
  return url;
};

export const getContacts = (params) => api.get("/api/contacts", { params });

// Chats
export const getChats = (params, signal) => api.get("/api/chats", { params, signal });
export const getChatCampaigns = () => api.get("/api/chats/campaigns");
export const getChatInfo = (id) => api.get(`/api/chats/${id}/info`);
export const pinChat = (id, pinned) => api.put(`/api/chats/${id}/pin`, { pinned });
export const markChatUnread = (id) => api.put(`/api/chats/${id}/unread`);
export const getQuickReplies = () => api.get("/api/chats/quick-replies");
export const addQuickReply = (data) => api.post("/api/chats/quick-replies", data);
export const deleteQuickReply = (id) => api.delete(`/api/chats/quick-replies/${id}`);

export const getContact = (id) => api.get(`/api/contacts/${id}`);

export const assignContact = (contactId, userId) => api.put(`/api/contacts/${contactId}/assign`, { user_id: userId });

export const getAccountHealth = () => api.get("/api/account-health");

export const getMe = () => api.get("/api/users/me");

export const getContactLists = () => api.get("/api/contact_lists");

// Client Team Members / Sub-logins
export const getTeamMembers = () => api.get("/api/users/team");
export const createTeamMember = (data) => api.post("/api/users/team", data);
export const deleteTeamMember = (id) => api.delete(`/api/users/team/${id}`);

// SaaS User Management & Dual Channel APIs
export const getUsers = () => api.get("/api/users");

export const getClientsDropdown = () => api.get("/api/users/clients-dropdown");

export const createUser = (data) => api.post("/api/users", data);

export const updateUser = (id, data) => api.put(`/api/users/${id}`, data);

export const deleteUser = (id, everything = false) =>
  api.delete(`/api/users/${id}`, { params: everything ? { everything: 1 } : undefined, timeout: 0 });
/** What deleting this account would remove. */
export const getAccountData = (id) => api.get(`/api/users/${id}/data`);

/** Saves a client, list, campaign, contact or media file as a ZIP on this computer. Returns the file name. */
export const downloadBackup = async ({ type, id, name }) => {
  const { data } = await api.get(`/api/backup/zip/${type}/${id}`, { responseType: "blob", timeout: 0 }).catch(async (err) => {
    // The reason arrives as a file too, because a file was asked for
    if (err.response?.data instanceof Blob) {
      const said = await err.response.data.text().then(JSON.parse).catch(() => ({}));
      throw new Error(said.error || "The ZIP could not be made. Try again.");
    }
    throw err;
  });
  const day = new Date().toLocaleDateString("en-CA");
  const file = `${String(name || type).replace(/[\\/:*?"<>|\s]+/g, "-").slice(0, 60)}-backup-${day}.zip`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(data);
  link.download = file;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  return file;
};
export const toggleUserBillingVisibility = (id, show_billing) => api.patch(`/api/users/${id}/billing-visibility`, { show_billing });

export const setWebWhatsAppAccess = (id, allowed) => api.patch(`/api/users/${id}/web-whatsapp`, { allowed });

// Numbers linked through WhatsApp Web
export const getLinkedNumbers = () => api.get("/api/web-whatsapp");
export const getAllLinkedNumbers = () => api.get("/api/web-whatsapp/all");
export const getLinkedNumber = (id) => api.get(`/api/web-whatsapp/${id}`);
export const linkNumber = (data) => api.post("/api/web-whatsapp", data);
export const reconnectNumber = (id, data) => api.post(`/api/web-whatsapp/${id}/connect`, data);
export const updateLinkedNumber = (id, data) => api.patch(`/api/web-whatsapp/${id}`, data);
export const unlinkNumber = (id) => api.post(`/api/web-whatsapp/${id}/logout`);
export const removeLinkedNumber = (id) => api.delete(`/api/web-whatsapp/${id}`);

// API keys (master admin only)
export const getApiKeys = () => api.get("/api/api-keys");
export const getApiSenders = (userId) => api.get("/api/api-keys/senders", { params: { user_id: userId } });
export const createApiKey = (data) => api.post("/api/api-keys", data);
export const stopApiKey = (id) => api.delete(`/api/api-keys/${id}`);

export const getChannelConfig = () => api.get("/api/users/channel-config");

export const saveChannelConfig = (data) => api.post("/api/users/channel-config", data);

export const testMetaCredentials = (data) => api.post("/api/users/test-meta", data);



export const getMessages = (contactId, limit = 100, offset = 0) =>
  api.get(`/api/messages/${contactId}`, { params: { limit, offset } });

export const markMessagesAsRead = (contactId) =>
  api.put(`/api/messages/${contactId}/read`);

export const sendMessage = (contactId, message, { replyTo, clientRef, channelId } = {}) =>
  api.post(`/api/messages/${contactId}`, { message, reply_to: replyTo, client_ref: clientRef, channel_id: channelId || undefined }, { safeToRepeat: !!clientRef });

export const deleteMessage = (messageId) =>
  api.delete(`/api/messages/${messageId}`);

export const sendMedia = (contactId, file, { caption, replyTo, clientRef, channelId } = {}) => {
  const formData = new FormData();
  formData.append("file", file);
  if (caption) formData.append("caption", caption);
  if (replyTo) formData.append("reply_to", replyTo);
  if (clientRef) formData.append("client_ref", clientRef);
  if (channelId) formData.append("channel_id", channelId);
  return api.post(`/api/messages/${contactId}/media`, formData, {
    safeToRepeat: !!clientRef,
    headers: { "Content-Type": "multipart/form-data" },
  });
};

export const sendTemplate = (contactId, templateName, languageCode = "en_US", components = [], channelId = null, clientRef = null) =>
  api.post(`/api/messages/${contactId}/template`, {
    template_name: templateName,
    language_code: languageCode,
    components,
    channel_id: channelId || undefined,
    client_ref: clientRef || undefined,
  }, { safeToRepeat: !!clientRef });

export const getCampaign = (id) => api.get(`/api/campaigns/${id}`);

export const createCampaign = (formData) =>
  api.post("/api/campaigns", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

export const getTemplates = (params, clientId) =>
  api.get("/api/templates", { params, headers: clientId ? { "x-client-id": clientId } : undefined });

export const deleteTemplate = (name, hsmId = null, channelId = null) =>
  api.delete(`/api/templates/${encodeURIComponent(name)}`, {
    params: {
      ...(hsmId ? { hsm_id: hsmId } : {}),
      ...(channelId ? { channel_id: channelId } : {}),
    },
  });

export const getMedia = () => api.get("/api/media");

export const uploadMedia = (formData) =>
  api.post("/api/media", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

export const deleteMedia = (id) => api.delete(`/api/media/${id}`);

export const addContact = (contactData) => api.post("/api/contacts", contactData);
export const updateContact = (id, contactData) => api.put(`/api/contacts/${id}`, contactData);
export const deleteContact = (id) => api.delete(`/api/contacts/${id}`);
export const deleteCampaign = (id) => api.delete(`/api/campaigns/${id}`);
export const addContactToList = (listId, contactData) => api.post(`/api/contact_lists/${listId}/contacts`, contactData);
export const deleteContactList = (id) => api.delete(`/api/contact_lists/${id}`);
export const deleteNotOnWaContacts = (listId) => api.delete(`/api/contact_lists/${listId}/not-on-whatsapp`);

// Billing & Wallet API
export const getBillingSummary = (params) => api.get("/api/billing/summary", { params });
export const getBillingTransactions = (params) => api.get("/api/billing/transactions", { params });
export const rechargeClientWallet = (data, requestKey) =>
  api.post("/api/billing/recharge", data, { headers: { "Idempotency-Key": requestKey || newRequestKey() } });
export const getAdminBillingClients = () => api.get("/api/billing/admin/clients");

export default api;
