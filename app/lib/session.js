/** The signed-in account, kept in this browser. */
import { disconnectSocket } from "./socket";

const MASTER = "piyushassudani";
const KEYS = ["token", "user", "user_role", "active_client_id", "active_client_name", "active_client_mode"];

export const getUser = () => {
  if (typeof window === "undefined") return null;
  try {
    return JSON.parse(localStorage.getItem("user") || "null");
  } catch {
    return null;
  }
};

export const isMasterUser = (user = getUser()) =>
  user?.role === "master_admin" || user?.username?.toLowerCase() === MASTER;

/** The server gives reports and ZIP files to administrators only. */
export const canDownloadData = (user = getUser()) => isMasterUser(user) || user?.role === "admin";

/** The workspace on screen: null means every client (master admin with none selected). */
export const getWorkspaceId = () => {
  if (typeof window === "undefined") return null;
  const user = getUser();
  if (isMasterUser(user)) return localStorage.getItem("active_client_id") || null;
  return user?.parent_client_id || user?.id || null;
};

/** Team logins work inside their owner's workspace, so compare workspaces, not logins. */
export const isMessageForWorkspace = (msg) => {
  const workspaceId = getWorkspaceId();
  if (!workspaceId) return isMasterUser();
  return !!msg?.contact_user_id && String(msg.contact_user_id) === String(workspaceId);
};

/** Ends the session completely, so the next person on this browser starts clean. */
export const clearSession = () => {
  disconnectSocket();
  KEYS.forEach((key) => localStorage.removeItem(key));
};
