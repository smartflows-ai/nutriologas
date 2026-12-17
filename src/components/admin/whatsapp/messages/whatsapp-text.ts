// Pure part of the WhatsApp text preview: splits a message into plain and bold pieces (*text* is bold in WhatsApp).
export interface TextPiece {
  text: string;
  bold: boolean;
}

const BOLD = /\*([^*\n]+)\*/g;

export function whatsAppPieces(text: string): TextPiece[] {
  const pieces: TextPiece[] = [];
  let last = 0;
  for (const match of Array.from(text.matchAll(BOLD))) {
    const at = match.index ?? 0;
    if (at > last) pieces.push({ text: text.slice(last, at), bold: false });
    pieces.push({ text: match[1], bold: true });
    last = at + match[0].length;
  }
  if (last < text.length) pieces.push({ text: text.slice(last), bold: false });
  return pieces;
}
