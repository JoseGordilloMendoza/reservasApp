import { formatLongDate, formatTime } from "./dates";
import { formatPrice } from "./format";
import { formatCode } from "./payment";
import type { BookingDetails } from "./types";
import { whatsappLink } from "./whatsapp";

/** "el lunes 30 de noviembre a las 17:00" */
const when = (booking: BookingDetails, timeZone: string) =>
  `el ${formatLongDate(booking.starts_at, timeZone)} a las ${formatTime(booking.starts_at, timeZone)}`;

/**
 * Opens the business's chat with the receipt message already written (D124). WhatsApp does not let a link
 * attach a picture, so the customer adds the photo of their receipt there. Null without a number to write to.
 */
export function receiptLink(booking: BookingDetails, businessWhatsapp: string, timeZone: string): string | null {
  const price = formatPrice(booking.price);
  return whatsappLink(
    businessWhatsapp,
    `Hola ${booking.business.name}, soy ${booking.customer_name}. Te envío el comprobante de pago de mi reserva ` +
      `${formatCode(booking.code)}: ${booking.service.name}, ${when(booking, timeZone)}.` +
      (price ? ` Monto: ${price}.` : ""),
  );
}

/**
 * Lets the customer tell a friend about the booking, by WhatsApp to whoever they choose. It carries the
 * business page, **never the ticket's own link**: that link can cancel the booking (D124).
 */
export function shareLink(booking: BookingDetails, timeZone: string, origin: string): string {
  const message =
    `Reservé ${booking.service.name} en ${booking.business.name}, ${when(booking, timeZone)}.` +
    (booking.business.address ? ` Queda en ${booking.business.address}.` : "") +
    ` ${origin}/${booking.business.slug}`;
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
