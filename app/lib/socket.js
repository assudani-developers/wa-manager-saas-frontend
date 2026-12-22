import { io } from "socket.io-client";

const SOCKET_URL = (process.env.NEXT_PUBLIC_API_URL || "https://wa-kapil.piyushassudani.in").replace(/\/+$/, "");

let socket = null;

export const getSocket = () => {
  if (!socket) {
    socket = io(SOCKET_URL, {
      transports: ["websocket", "polling"],
      // Read on every (re)connect, so a new login is always used
      auth: (cb) => cb({ token: localStorage.getItem("token") }),
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      timeout: 20000,
    });

    // The server refuses sockets without a valid login; it is not a network problem, so retry gently
    socket.on("connect_error", (err) => {
      if (err.message === "unauthorized" && localStorage.getItem("token")) {
        setTimeout(() => socket && !socket.connected && socket.connect(), 15000);
      }
    });
    socket.on("disconnect", (reason) => {
      if (reason === "io server disconnect" && localStorage.getItem("token")) {
        setTimeout(() => socket && !socket.connected && socket.connect(), 3000);
      }
    });
  }

  return socket;
};

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};
