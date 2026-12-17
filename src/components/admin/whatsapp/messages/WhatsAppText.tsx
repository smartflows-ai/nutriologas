// Draws a message the way WhatsApp does for the patient. Plain React nodes, never raw HTML: the text comes from the business.
import { whatsAppPieces } from "./whatsapp-text";

export default function WhatsAppText({ text }: { text: string }) {
  return (
    <>
      {whatsAppPieces(text).map((piece, index) =>
        piece.bold ? <strong key={index} className="font-semibold">{piece.text}</strong> : <span key={index}>{piece.text}</span>,
      )}
    </>
  );
}
