"use client";

import { useEffect, useState } from "react";
import DeleteDialog from "../components/DeleteDialog";
import { deleteUser, getAccountData } from "../lib/api";

const ROWS = [
  ["contacts", "Contacts"],
  ["messages", "Messages"],
  ["campaigns", "Campaigns"],
  ["lists", "Contact lists"],
  ["media", "Media files"],
  ["wallet_entries", "Wallet entries"],
  ["numbers", "WhatsApp numbers"],
  ["team_logins", "Team logins"],
];

/** Deletes a client account with everything in it, after showing what that is. */
export default function DeleteClientDialog({ user, onDeleted, onClose }) {
  const [counts, setCounts] = useState(null);
  const [failed, setFailed] = useState("");

  useEffect(() => {
    let open = true;
    getAccountData(user.id)
      .then((res) => open && setCounts(res.data))
      .catch((err) => open && setFailed(err.response?.data?.error || "Could not count this client's data."));
    return () => { open = false; };
  }, [user.id]);

  const found = ROWS.filter(([key]) => counts?.[key] > 0);
  return (
    <DeleteDialog
      title={`Delete ${user.username}?`}
      text={found.length || !counts ? "The login stops and all of this is deleted for good:" : "This account is empty. Only its login is deleted."}
      details={
        <>
          {failed && <p className="delete-error" role="alert">{failed}</p>}
          {!counts && !failed && <p className="delete-wait">Counting...</p>}
          {found.length > 0 && (
            <dl className="delete-counts">
              {found.map(([key, label]) => (
                <div key={key}><dt>{label}</dt><dd>{counts[key].toLocaleString("en-IN")}</dd></div>
              ))}
            </dl>
          )}
          {counts?.kept_contacts > 0 && (
            <p className="delete-wait">
              {counts.kept_contacts.toLocaleString("en-IN")} {counts.kept_contacts === 1 ? "contact stays because another account uses it" : "contacts stay because other accounts use them"} too.
            </p>
          )}
        </>
      }
      action="Delete everything"
      ready={!!counts}
      backup={{ type: "client", id: user.id, name: user.username }}
      run={async () => {
        await deleteUser(user.id, true);
        onDeleted(user);
      }}
      onClose={onClose}
    />
  );
}
