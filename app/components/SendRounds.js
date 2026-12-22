import { CheckCircle2, AlertTriangle } from "lucide-react";
import { format } from "date-fns";

const people = (n) => `${Number(n).toLocaleString("en-IN")} ${Number(n) === 1 ? "person" : "people"}`;

/** First send, then each repeat: how many were tried and how many got it. */
export default function SendRounds({ campaign }) {
  const rounds = campaign.rounds || [];
  const totals = campaign.people;
  if (!rounds.length || !totals) return null;
  const doubled = Number(totals.doubled_people);

  return (
    <section className="panel">
      <h3 className="panel-title">First send and repeats</h3>
      {doubled === 0 ? (
        <p className="once"><CheckCircle2 size={18} /> Nobody got this campaign twice</p>
      ) : (
        <p className="once warn"><AlertTriangle size={18} /> {people(doubled)} got it twice in an earlier send</p>
      )}
      <table className="rounds">
        <thead>
          <tr><th>Try</th><th>People</th><th>Delivered</th><th>On the way</th><th>Failed</th></tr>
        </thead>
        <tbody>
          {rounds.map((r) => (
            <tr key={r.round}>
              <td>
                {r.round === 1 ? "First time" : `Repeat ${r.round - 1}`}
                <small>{r.round === 1 ? format(new Date(r.started_at), "d MMM, h:mm a") : "Only people who had failed"}</small>
              </td>
              <td>{r.tried}</td>
              <td className="good">{r.delivered}</td>
              <td>{r.reached - r.delivered}</td>
              <td className={r.failed ? "bad" : ""}>{r.failed}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td>In total</td><td>{totals.total_messages}</td><td className="good">{totals.total_delivered + totals.total_read}</td><td>{totals.total_reached - totals.total_delivered - totals.total_read}</td><td className={totals.total_failed ? "bad" : ""}>{totals.total_failed}</td></tr>
        </tfoot>
      </table>
      <ul className="rounds-left">
        {campaign.unsent_count > 0 && <li><b>{people(campaign.unsent_count)}</b> can be messaged now with Resume.</li>}
        {campaign.waiting_count > 0 && (
          <li>
            <b>{people(campaign.waiting_count)}</b> reached WhatsApp&apos;s marketing limit and must wait 24 hours
            {campaign.waiting_until ? `. The first can be tried again on ${format(new Date(campaign.waiting_until), "d MMM, h:mm a")}.` : "."}
          </li>
        )}
        {campaign.unconfirmed_count > 0 && (
          <li><b>{people(campaign.unconfirmed_count)}</b>: WhatsApp never confirmed the message. They are not messaged again, because it may have arrived.</li>
        )}
      </ul>
    </section>
  );
}
