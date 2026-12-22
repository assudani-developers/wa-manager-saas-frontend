import { format } from "date-fns";

const n = (value) => Number(value || 0).toLocaleString("en-IN");
const people = (value) => `${n(value)} ${Number(value) === 1 ? "person" : "people"}`;

/**
 * Where each person's message is now. Everyone is in exactly one of the three groups,
 * so delivered + on the way + failed is always the number of people messaged.
 */
export default function CampaignTotals({ campaign }) {
  const tried = Number(campaign.total_messages || 0);
  if (tried === 0) {
    return <p className="totals-head">{people(campaign.total_recipients)} in this campaign. Nothing sent yet.</p>;
  }
  const read = Number(campaign.total_read || 0);
  const delivered = Number(campaign.total_delivered || 0) + read;
  const failed = Number(campaign.total_failed || 0);
  const onTheWay = tried - delivered - failed;
  const toSend = Number(campaign.never_attempted_count || 0);
  const waiting = Math.min(Number(campaign.waiting_count || 0), failed);
  const again = Math.min(Number(campaign.retryable_failed_count || 0), failed - waiting);
  const final = failed - waiting - again;
  const groups = [
    { key: "delivered", label: "Delivered", value: delivered },
    { key: "way", label: "On the way", value: onTheWay },
    { key: "failed", label: "Failed", value: failed },
  ];

  return (
    <div className="totals">
      <p className="totals-head"><b>{people(tried)}</b> messaged{toSend > 0 && <>, {n(toSend)} still to send</>}</p>
      <div className="totals-bar" aria-hidden="true">
        {groups.map((g) => g.value > 0 && <i key={g.key} className={g.key} style={{ flexGrow: g.value }} />)}
      </div>
      <dl>
        {groups.map((g) => (
          <div key={g.key} className={g.key}>
            <dt>{g.label}</dt>
            <dd>{n(g.value)}</dd>
          </div>
        ))}
      </dl>
      <ul>
        {delivered > 0 && <li><b>{n(read)}</b> of the {n(delivered)} delivered {read === 1 ? "has" : "have"} been read</li>}
        {waiting > 0 && <li><b>{n(waiting)}</b> failed on WhatsApp&apos;s marketing limit. {campaign.waiting_until ? `You can try again from ${format(new Date(campaign.waiting_until), "d MMM, h:mm a")}.` : "You can try again after 24 hours."}</li>}
        {again > 0 && <li><b>{n(again)}</b> failed and can be tried again now</li>}
        {final > 0 && <li><b>{n(final)}</b> failed and will not be tried again</li>}
      </ul>
    </div>
  );
}
