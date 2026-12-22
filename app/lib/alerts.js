/** Sound and desktop alerts for new customer messages. Each person turns them on for their own browser. */
const KEY = "message_alerts";
let audio = null;
let lastSound = 0;

export const alertsOn = () => {
  try {
    return localStorage.getItem(KEY) === "on";
  } catch {
    return false;
  }
};

const beep = () => {
  if (Date.now() - lastSound < 1500) return;
  lastSound = Date.now();
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const gain = audio.createGain();
    gain.connect(audio.destination);
    gain.gain.setValueAtTime(0.12, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.35);
    const tone = audio.createOscillator();
    tone.frequency.setValueAtTime(740, audio.currentTime);
    tone.frequency.setValueAtTime(988, audio.currentTime + 0.1);
    tone.connect(gain);
    tone.start();
    tone.stop(audio.currentTime + 0.35);
  } catch {}
};

export const setAlerts = async (on) => {
  localStorage.setItem(KEY, on ? "on" : "off");
  if (!on) return;
  beep();
  if (typeof Notification !== "undefined" && Notification.permission === "default") {
    await Notification.requestPermission().catch(() => {});
  }
};

export const alertNewMessage = ({ name, text, contactId }) => {
  if (!alertsOn()) return;
  beep();
  if (document.visibilityState === "visible" || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    const note = new Notification(name, { body: text, icon: "/logo-mark.webp", tag: String(contactId) });
    note.onclick = () => {
      window.focus();
      window.location.assign(`/chat?contact=${contactId}`);
    };
  } catch {}
};
