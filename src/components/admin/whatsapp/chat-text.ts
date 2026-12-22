// src/components/admin/whatsapp/chat-text.ts
// WhatsApp text formatting normalizer to Standard Markdown: used by the chat bubbles and the list preview.
export const parseWhatsAppToMarkdown = (text: string) => {
  if (!text) return "";
  let md = text;
  // Convert *bold* (WhatsApp) to **bold** (Markdown), ignore already **bold**
  md = md.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '**$1**');
  // Convert _italic_ to *italic*
  md = md.replace(/(?<!\_)\_(?!\_)(.+?)(?<!\_)\_(?!\_)/g, '*$1*');
  // Convert ~strikethrough~ to ~~strikethrough~~
  md = md.replace(/(?<!\~)\~(?!\~)(.+?)(?<!\~)\~(?!\~)/g, '~~$1~~');
  return md;
};
