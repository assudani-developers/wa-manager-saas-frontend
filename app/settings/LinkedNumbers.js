"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QrCode, KeyRound, Plus } from "lucide-react";
import {
  getAllLinkedNumbers, getLinkedNumber, getLinkedNumbers, linkNumber, reconnectNumber, removeLinkedNumber, setWebWhatsAppAccess, unlinkNumber, updateLinkedNumber,
} from "../lib/api";
import { useToast } from "../components/ToastProvider";
import { getSocket } from "../lib/socket";
import { getWorkspaceId, isMasterUser } from "../lib/session";
import LoadError from "../components/LoadError";

const STATES = {
  connected: "Connected", connecting: "Connecting", waiting: "Waiting for the phone", stopped: "Not connected", logged_out: "Not linked",
};
const errorText = (err, fallback) => err.response?.data?.error || fallback;

/** Links a phone by QR or by code. `number` is set when an existing entry is being connected again. */
function LinkDialog({ number, onClose }) {
  const { showSuccess } = useToast();
  const [name, setName] = useState("");
  const [method, setMethod] = useState("qr");
  const [phone, setPhone] = useState(number?.display_phone_number || "");
  const [link, setLink] = useState(null); // { id, status, qr, pairing_code, error }
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const id = link?.id;
  const running = ["connecting", "waiting"].includes(link?.status);

  const start = async (e) => {
    e?.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      const target = id || number?.id;
      const data = { name, method, phone };
      const res = target ? await reconnectNumber(target, data) : await linkNumber(data);
      setLink({ id: target || res.data.id, ...res.data });
    } catch (err) {
      setProblem(errorText(err, "Could not start linking. Try again."));
    } finally {
      setBusy(false);
    }
  };

  // The code changes every few seconds until the phone has read it
  useEffect(() => {
    if (!id || !running) return;
    const timer = setInterval(async () => {
      try {
        const { data } = await getLinkedNumber(id);
        setLink({ ...data, id });
      } catch {
        // the next check tries again
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [id, running]);

  const connected = link?.status === "connected";
  useEffect(() => {
    if (!connected) return;
    showSuccess("Number linked.");
    onClose();
  }, [connected, onClose, showSuccess]);

  const close = async () => {
    // A number that was never linked should not stay in the list
    if (id && !number && !connected) await removeLinkedNumber(id).catch(() => {});
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={close}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="link-title" onClick={(e) => e.stopPropagation()} style={{ maxHeight: "92vh", overflowY: "auto" }}>
        <h2 className="modal-title" id="link-title">{number ? `Link ${number.display_phone_number || number.channel_name} again` : "Link a WhatsApp number"}</h2>
        {!link ? (
          <form onSubmit={start}>
            {!number && (
              <div className="form-group">
                <label className="form-label" htmlFor="link-name">Name for this number</label>
                <input id="link-name" className="form-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Shop counter phone" autoFocus />
              </div>
            )}
            <div className="link-ways sender-picks" role="radiogroup" aria-label="How to link" style={{ marginBottom: "18px" }}>
              <button type="button" role="radio" aria-checked={method === "qr"} onClick={() => setMethod("qr")}>
                <QrCode size={20} /><strong>Scan a QR</strong><span>You have the phone with you</span>
              </button>
              <button type="button" role="radio" aria-checked={method === "code"} onClick={() => setMethod("code")}>
                <KeyRound size={20} /><strong>Type a code</strong><span>No camera needed</span>
              </button>
            </div>
            {method === "code" && (
              <div className="form-group">
                <label className="form-label" htmlFor="link-phone">WhatsApp number with country code</label>
                <input id="link-phone" className="form-input" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" required />
              </div>
            )}
            {problem && <p style={{ color: "var(--red)", fontSize: "14px" }}>{problem}</p>}
            <div className="modal-actions" style={{ marginTop: "20px" }}>
              <button type="button" className="btn-secondary" onClick={close}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Starting..." : method === "qr" ? "Show the QR" : "Get the code"}</button>
            </div>
          </form>
        ) : (
          <>
            {running ? (
              <>
                {link.qr ? (
                  <img className="link-qr" src={link.qr} alt="QR code to scan with WhatsApp" />
                ) : link.pairing_code ? (
                  <p className="link-code">{link.pairing_code.replace(/^(.{4})(.{4})$/, "$1-$2")}</p>
                ) : (
                  <div className="link-wait"><div><div className="loading-spinner" style={{ margin: "0 auto 12px" }} />Asking WhatsApp for a code</div></div>
                )}
                <ol className="link-steps">
                  <li>Open WhatsApp on the phone.</li>
                  <li>Go to Settings, then Linked devices, then Link a device.</li>
                  <li>{method === "qr" ? "Point the camera at this QR." : "Choose Link with phone number instead and type this code."}</li>
                </ol>
              </>
            ) : (
              <p style={{ fontSize: "15px" }}>{link.error || "The code expired before it was used. Try again."}</p>
            )}
            {problem && <p style={{ color: "var(--red)", fontSize: "14px" }}>{problem}</p>}
            <div className="modal-actions" style={{ marginTop: "20px" }}>
              <button type="button" className="btn-secondary" onClick={close}>Cancel</button>
              {!running && <button type="button" className="btn-primary" disabled={busy} onClick={start}>Try again</button>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function LinkedNumbers({ showAll }) {
  const { showSuccess, showError } = useToast();
  const [data, setData] = useState(null);
  const [others, setOthers] = useState([]);
  const [linking, setLinking] = useState(null); // {} for a new number, { number } for an old one
  const [busyId, setBusyId] = useState(null);
  const [failed, setFailed] = useState("");
  const master = isMasterUser();
  const timer = useRef(null);

  const load = useCallback(async () => {
    try {
      const [own, all] = await Promise.all([getLinkedNumbers(), showAll ? getAllLinkedNumbers() : null]);
      setData(own.data);
      setFailed("");
      const ids = new Set(own.data.numbers.map((n) => n.id));
      setOthers((all?.data.numbers || []).filter((n) => !ids.has(n.id)));
    } catch (err) {
      setFailed(errorText(err, "Linked numbers did not load."));
    }
  }, [showAll]);

  useEffect(() => {
    load();
    const socket = getSocket();
    const onChange = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(load, 400);
    };
    socket.on("web_whatsapp_changed", onChange);
    return () => {
      clearTimeout(timer.current);
      socket.off("web_whatsapp_changed", onChange);
    };
  }, [load]);

  const closeDialog = useCallback(() => {
    setLinking(null);
    load();
  }, [load]);

  const run = async (number, work, done) => {
    setBusyId(number.id);
    try {
      await work();
      if (done) showSuccess(done);
      await load();
    } catch (err) {
      showError(errorText(err, "That did not work. Try again."));
    } finally {
      setBusyId(null);
    }
  };

  const unlink = (n) =>
    window.confirm(`Unlink ${n.display_phone_number}? Chats stay here, but new messages stop until you link it again.`) &&
    run(n, () => unlinkNumber(n.id), "Number unlinked.");
  const remove = (n) =>
    window.confirm(`Remove ${n.display_phone_number || n.channel_name}? Its campaigns cannot continue afterwards. Chats stay.`) &&
    run(n, () => removeLinkedNumber(n.id), "Number removed.");
  const changeLimit = (n) => {
    const value = window.prompt(
      "How many campaign and API messages may this number send in a day? Leave it empty for the safe automatic limit, which starts at 20 and grows to 120 in two weeks. A higher number makes a block more likely.",
      n.daily_limit_chosen ? n.daily_limit : ""
    );
    if (value !== null) run(n, () => updateLinkedNumber(n.id, { daily_limit: value.trim() ? Number(value) : null }), "Daily limit saved.");
  };

  if (failed && !data) return <LoadError text={failed} onRetry={load} />;
  if (data && !data.allowed) {
    const turnOn = () => run({ id: "access" }, () => setWebWhatsAppAccess(getWorkspaceId(), true), "WhatsApp Web is on for this client.");
    return (
      <section className="panel">
        <h2 className="panel-title">WhatsApp Web is off for this account</h2>
        <p className="panel-note">{master ? "Turn it on to link this client's phone. You can turn it off again under Clients." : "Ask your administrator to turn it on."}</p>
        {master && <button type="button" className="btn-primary" style={{ marginTop: "16px" }} disabled={busyId === "access"} onClick={turnOn}>Turn on for this client</button>}
      </section>
    );
  }
  if (!data) return <div className="loading-container"><div className="loading-spinner" /></div>;
  const manage = data.can_manage;

  const row = (n, own) => (
    <div className="link-row" key={n.id}>
      <div className="link-main">
        <strong>{n.display_phone_number || n.channel_name}</strong>
        <span>{own ? n.channel_name : `${n.client_username}, ${n.channel_name}`}. {n.sent_today} of {n.daily_limit} campaign and API messages used today{n.daily_limit_chosen ? "" : ", a limit that grows as the number gets older"}.</span>
        {n.error && n.status !== "connected" && <span className="problem">{n.error}</span>}
      </div>
      <span className={`link-state ${n.status}`}>{STATES[n.status] || n.status}</span>
      {own && manage && (
        <div className="link-actions">
          {n.status === "stopped" && n.display_phone_number && (
            <button type="button" className="btn-secondary" disabled={busyId === n.id} onClick={() => run(n, () => reconnectNumber(n.id, {}))}>Connect</button>
          )}
          {["stopped", "logged_out"].includes(n.status) && (
            <button type="button" className="btn-primary" onClick={() => setLinking({ number: n })}>Link again</button>
          )}
          {master && <button type="button" className="btn-secondary" disabled={busyId === n.id} onClick={() => changeLimit(n)}>Daily limit</button>}
          {n.status === "connected" && <button type="button" className="btn-secondary" disabled={busyId === n.id} onClick={() => unlink(n)}>Unlink</button>}
          <button type="button" className="btn-secondary" disabled={busyId === n.id} onClick={() => remove(n)}>Remove</button>
        </div>
      )}
    </div>
  );

  return (
    <>
      <section className="panel">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "16px", flexWrap: "wrap" }}>
          <div>
            <h2 className="panel-title">Numbers linked by WhatsApp Web</h2>
            <p className="panel-note">Use a normal WhatsApp number here, linked from the phone. Chats and campaigns are saved in this panel.</p>
          </div>
          {manage && <button type="button" className="btn-primary" onClick={() => setLinking({})}><Plus size={18} /> Link a number</button>}
        </div>
        <div style={{ marginTop: "12px" }}>
          {data.numbers.length ? data.numbers.map((n) => row(n, true)) : <p style={{ padding: "18px 0 4px", color: "var(--ink-3)" }}>No number is linked yet.</p>}
        </div>
        <div className="note-box">
          Link a business number, not a personal one: every new one-to-one chat on that phone appears here. This is not WhatsApp&apos;s official API, and WhatsApp can block a number that sends to many strangers. To lower that risk, campaigns go out slowly, with breaks, from 9 AM to 8 PM, up to a daily limit.
        </div>
      </section>

      {others.length > 0 && (
        <section className="panel" style={{ marginTop: "20px" }}>
          <h2 className="panel-title">Clients&apos; linked numbers</h2>
          <p className="panel-note">To manage one, choose that client at the top of the page.</p>
          <div style={{ marginTop: "8px" }}>{others.map((n) => row(n, false))}</div>
        </section>
      )}

      {linking && <LinkDialog number={linking.number} onClose={closeDialog} />}
    </>
  );
}
