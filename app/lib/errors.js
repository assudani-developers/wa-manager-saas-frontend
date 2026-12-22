/**
 * Plain words for what went wrong.
 * WhatsApp's own sentences ("healthy ecosystem engagement") say neither what happened nor what to do next.
 */
const DELIVERY = [
  [/^not confirmed|^read e[a-z]+|^write e[a-z]+|socket hang up|econnreset|^timeout of/i, "WhatsApp did not confirm this message. It may have arrived, so it is not sent again by itself."],
  [/healthy ecosystem|131049/i, "WhatsApp limits how many marketing messages one person gets, and this person has reached it. Try again after 24 hours."],
  [/part of an experiment|130472/i, "WhatsApp does not deliver marketing messages to this person. They can still write to you first."],
  [/undeliverable|not on whatsapp|131026/i, "This number is not on WhatsApp, or it cannot receive this message."],
  [/re-engagement|more than 24 hours|131047/i, "More than 24 hours have passed since their last message. Send a template instead."],
  [/spam rate limit|131048/i, "WhatsApp slowed this number down because people blocked or reported it. Wait a day, then send to fewer people."],
  [/pair rate limit|131056/i, "Too many messages went to this one person in a short time. Wait a few minutes."],
  [/rate limit|throughput|too many calls|130429|\b80007\b/i, "Too many messages went out at once. Wait a few minutes, then try again."],
  [/paid message account|payment issue|eligibility payment|131042/i, "The Meta account has a payment problem. Add or fix the payment method in Meta Business Suite."],
  [/(invalid|expired|validating|malformed)[^.]*access token|access token[^.]*(invalid|expired)|session has expired|oauthexception/i, "The connection to Meta has expired. Add a new access token in Settings."],
  [/account (has been )?locked|account.*restricted|temporarily blocked for policies|131031/i, "WhatsApp has restricted this business account. Open Meta Business Suite to see why."],
  [/phone number not registered|133010/i, "This sender number is not registered with WhatsApp. Register it in Meta Business Suite."],
  [/number of parameters|parameter format|parameters? (does|do) not match|13200[05]|132012/i, "The blanks in this template were not filled the way WhatsApp expects. Check the template and try again."],
  [/template.*does not exist|template name.*translation|132001/i, "This template was not found on this number, or not in this language."],
  [/template.*(paused|disabled)|132015|132016/i, "WhatsApp has paused this template because of low quality. Choose another one."],
  [/media (upload|download) error|13105[23]/i, "WhatsApp could not open the photo or file. Upload it again."],
  [/^(\(#?\d+\) )?something went wrong|131000|131016|service unavailable/i, "WhatsApp had a problem on its side. Try again in a few minutes."],
];

/** Known WhatsApp and connection errors in plain words; anything else is returned as it is. */
export const plainReason = (raw) => {
  const text = typeof raw === "string" ? raw.trim() : "";
  return DELIVERY.find(([pattern]) => pattern.test(text))?.[1] || text;
};

/** Why a message failed. Never empty. */
export const deliveryReason = (raw) => plainReason(raw) || "WhatsApp did not accept this message.";

const STATUS = {
  403: "You do not have access to this.",
  404: "This was not found. It may have been deleted.",
  408: "The server took too long to answer. Try again.",
  413: "This file is too large.",
  429: "Too many requests at once. Wait a minute, then try again.",
};

/** What to tell the person when a request to our own server fails. */
export const requestReason = (error) => {
  if (!error.response) {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return "You are offline. Check your internet, then try again.";
    if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") return "The server took too long to answer. Try again.";
    return "Could not reach the server. Check your internet, then try again.";
  }
  const { status, data } = error.response;
  const said = typeof data?.error === "string" ? data.error : "";
  if (said && !/^internal server error$/i.test(said)) return plainReason(said);
  if (status >= 500) return "The server had a problem. Try again in a moment.";
  return STATUS[status] || "";
};
