/**
 * The ticket as a picture (D147), to send by WhatsApp or keep in the gallery. Drawn here on a canvas, from the
 * booking's own data: nothing is uploaded and no library is needed. It says what the ticket on screen says, in
 * the same order (D145), without the buttons. The logo is left out: it comes from another address, and a canvas
 * that draws it can no longer be saved.
 */
import { formatLongDate, formatTime } from "./dates";
import { formatDuration, formatPrice } from "./format";
import { formatCode } from "./payment";
import { STATUS_LABEL } from "./status";
import type { BookingDetails } from "./types";

export interface TicketContent {
  category: string | null;
  business: string;
  booked: string;
  status: string;
  date: string;
  time: string;
  facts: [string, string][];
  address: string | null;
  code: string;
}

const PAYMENT: Record<BookingDetails["payment_status"], string> = {
  unpaid: "Por pagar",
  deposit: "Adelanto registrado",
  paid: "Pagado",
};

/** What the picture says, line by line. */
export function ticketContent(booking: BookingDetails, timeZone: string, category: string | null = null): TicketContent {
  const date = formatLongDate(booking.starts_at, timeZone);
  const price = formatPrice(booking.price);
  return {
    category,
    business: booking.business.name,
    booked: `${booking.resource.name} · ${booking.service.name}`,
    status: STATUS_LABEL[booking.status],
    date: date.charAt(0).toUpperCase() + date.slice(1),
    time: `${formatTime(booking.starts_at, timeZone)} a ${formatTime(booking.ends_at, timeZone)}`,
    facts: [
      ["Duración", formatDuration(booking.duration_minutes)],
      ["A nombre de", booking.customer_name],
      ...(price ? ([["Precio", price], ["Pago", PAYMENT[booking.payment_status]]] as [string, string][]) : []),
    ],
    address: booking.business.address || null,
    code: formatCode(booking.code),
  };
}

const WIDTH = 1080;
/** The ticket is a white card on the brand blue, with the blue showing through its notches. */
const FRAME = 56;
const PAD = FRAME + 60;
const RIGHT = WIDTH - FRAME;
const SANS = '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", system-ui, sans-serif';
const MONO = '"Geist Mono Variable", ui-monospace, monospace';
const INK = "#172747";
const MUTED = "#5b6b8c";
const TINT = "#eaf0ff";
const EDGE = "#d4def0";
const BRAND = "#1238c9";
const STATUS_INK: Record<string, string> = { Pendiente: "#8a5a00", Confirmada: "#0b6a50" };

/** The lines a text takes at most `width` wide. */
function wrap(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (context.measureText(next).width <= width || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Draws the ticket. Called twice: first only to measure (nothing painted), then to paint at the right size. */
function paint(context: CanvasRenderingContext2D, ticket: TicketContent, draw: boolean, headEnd = 0): { height: number; headEnd: number; cardEnd: number } {
  const inner = WIDTH - PAD * 2;
  let y = FRAME + 64;
  const text = (value: string, font: string, color: string, size: number, gap = 0.3) => {
    context.font = font;
    for (const line of wrap(context, value, inner)) {
      y += size;
      if (draw) {
        context.fillStyle = color;
        context.fillText(line, PAD, y);
      }
      y += size * gap;
    }
  };
  const perforation = () => {
    y += 36;
    if (draw) {
      context.strokeStyle = EDGE;
      context.lineWidth = 3;
      context.setLineDash([14, 12]);
      context.beginPath();
      context.moveTo(FRAME + 40, y);
      context.lineTo(RIGHT - 40, y);
      context.stroke();
      context.setLineDash([]);
      context.fillStyle = BRAND;
      for (const x of [FRAME, RIGHT]) {
        context.beginPath();
        context.arc(x, y, 26, 0, Math.PI * 2);
        context.fill();
      }
    }
    y += 36;
  };

  // The head, tinted: what kind of place, its name, and what is booked in it.
  if (draw) {
    context.fillStyle = TINT;
    context.fillRect(FRAME, FRAME, RIGHT - FRAME, headEnd - FRAME);
  }
  if (ticket.category) text(ticket.category, `600 32px ${SANS}`, MUTED, 32, 0.6);
  text(ticket.business, `800 68px ${SANS}`, INK, 68, 0.18);
  y += 10;
  text(ticket.booked, `600 38px ${SANS}`, INK, 38, 0.35);
  y += 14;
  text(ticket.status, `800 36px ${SANS}`, STATUS_INK[ticket.status] ?? INK, 36);
  y += 20;
  const end = y + 36;
  perforation();


  text(ticket.date, `700 44px ${SANS}`, INK, 44, 0.4);
  text(ticket.time, `700 76px ${MONO}`, INK, 76, 0.4);
  y += 20;

  // The facts, two to a row.
  const column = inner / 2;
  for (let index = 0; index < ticket.facts.length; index += 2) {
    const row = ticket.facts.slice(index, index + 2);
    y += 30;
    row.forEach(([label, value], side) => {
      if (!draw) return;
      context.font = `500 30px ${SANS}`;
      context.fillStyle = MUTED;
      context.fillText(label, PAD + side * column, y);
      context.font = `700 36px ${SANS}`;
      context.fillStyle = INK;
      context.fillText(wrap(context, value, column - 24)[0]!, PAD + side * column, y + 48);
    });
    y += 48 + 26;
  }

  if (ticket.address) {
    y += 8;
    text("Dónde", `500 30px ${SANS}`, MUTED, 30, 0.45);
    text(ticket.address, `700 36px ${SANS}`, INK, 36);
  }

  perforation();
  text("Tu código", `700 28px ${SANS}`, MUTED, 28, 0.6);
  text(ticket.code, `700 84px ${MONO}`, INK, 84, 0.5);
  text("Al llegar, muestra este código o di tu nombre. No reemplaza un comprobante de pago.", `500 30px ${SANS}`, MUTED, 30, 0.45);
  const cardEnd = y + 40;
  return { height: cardEnd + 120, headEnd: end, cardEnd };
}

/** The ticket as a PNG file, ready to share. Null where the browser cannot draw. */
export async function ticketFile(booking: BookingDetails, timeZone: string, category: string | null = null): Promise<File | null> {
  const ticket = ticketContent(booking, timeZone, category);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return null;
  try {
    await Promise.all([document.fonts?.load(`800 68px ${SANS}`), document.fonts?.load(`700 76px ${MONO}`), document.fonts?.ready]);
  } catch {
    // The system font is fine too.
  }
  canvas.width = WIDTH;
  const { height, headEnd, cardEnd } = paint(context, ticket, false);
  canvas.height = height;
  context.fillStyle = BRAND;
  context.fillRect(0, 0, WIDTH, height);
  context.fillStyle = "#ffffff";
  context.beginPath();
  context.roundRect(FRAME, FRAME, RIGHT - FRAME, cardEnd - FRAME, 36);
  context.fill();
  context.save();
  context.clip();
  paint(context, ticket, true, headEnd);
  context.restore();
  // Under the card, on the blue, whose ticket it is.
  context.font = `800 34px ${SANS}`;
  context.fillStyle = "#ffffff";
  context.textAlign = "center";
  context.fillText("Reservado con MiReserva", WIDTH / 2, cardEnd + 72);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  return blob ? new File([blob], `boleto-${booking.code}.png`, { type: "image/png" }) : null;
}
