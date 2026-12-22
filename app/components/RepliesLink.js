import Link from "next/link";
import { ChevronRight, MessageCircleReply } from "lucide-react";

/** How many people replied to a campaign. A click opens exactly those chats. */
export default function RepliesLink({ campaign }) {
  const replies = Number(campaign.reply_count || 0);
  const unread = Number(campaign.unread_reply_count || 0);
  return (
    <Link href={`/chat?campaign=${campaign.id}&filter=replied`} className={`replies-link ${replies ? "has" : ""}`}>
      <MessageCircleReply size={20} />
      <span>
        <strong>{replies === 0 ? "No replies yet" : `${replies.toLocaleString("en-IN")} ${replies === 1 ? "person" : "people"} replied`}</strong>
        <small>{replies === 0 ? "They will show here as they come in" : unread > 0 ? `${unread} waiting for you to read` : "Open their chats"}</small>
      </span>
      <ChevronRight size={18} />
    </Link>
  );
}
