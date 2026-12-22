/**
 * An approved template as an ordinary message, for numbers linked by WhatsApp Web.
 * Those numbers can only send text and files, so buttons become lines with their link.
 */
export const templateToText = (template) => {
  const part = (type) => template?.components?.find((c) => c.type === type);
  // Same order as Meta campaigns: the first blank is the name, the second the city
  const fill = (text) =>
    String(text || "")
      .replace(/\{\{\s*1\s*\}\}/g, "{{name}}")
      .replace(/\{\{\s*2\s*\}\}/g, "{{city}}")
      .replace(/\{\{\s*\d+\s*\}\}/g, "Update");
  const header = part("HEADER");
  const buttons = (part("BUTTONS")?.buttons || [])
    .map((b) => {
      if (b.type === "URL" && b.url && !b.url.includes("{{")) return `${b.text}: ${b.url}`;
      if (b.type === "PHONE_NUMBER" && b.phone_number) return `${b.text}: ${b.phone_number}`;
      if (b.type === "QUICK_REPLY") return `Reply "${b.text}"`;
      return null;
    })
    .filter(Boolean);
  return [
    header?.format === "TEXT" && header.text && `*${fill(header.text)}*`,
    fill(part("BODY")?.text),
    buttons.join("\n"),
    part("FOOTER")?.text && `_${part("FOOTER").text}_`,
  ]
    .filter(Boolean)
    .join("\n\n");
};

/** Blanks nobody will fill in, such as {{first_name}}. */
export const unknownBlanks = (text) =>
  [...new Set(String(text || "").match(/\{\{[^{}]*\}\}/g) || [])].filter((b) => !/^\{\{\s*(name|city|1|2)\s*\}\}$/i.test(b));
