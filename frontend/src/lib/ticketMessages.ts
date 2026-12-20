import { formatLongDate, formatTime } from "./dates";
import { formatPrice } from "./format";
import { formatCode } from "./payment";
import { PAY_WITH_LABEL } from "./paymentMethods";
import type { PayWith } from "./paymentMethods";
import type { BookingDetails } from "./types";
import { whatsappLink } from "./whatsapp";

/** "el lunes 30 de noviembre a las 17:00" */
const when = (booking: BookingDetails, timeZone: string) =>
  `el ${formatLongDate(booking.starts_at, timeZone)} a las ${formatTime(booking.starts_at, timeZone)}`;

/**
 * Opens the business's chat with the receipt message already written (D124). WhatsApp does not let a link
 * attach a picture, so the customer adds the photo of their receipt there. Null without a number to write to.
 */
export function receiptLink(booking: BookingDetails, businessWhatsapp: string, timeZone: string, payWith: PayWith | null = null): string | null {
  const price = formatPrice(booking.price);
  return whatsappLink(
    businessWhatsapp,
    `Hola ${booking.business.name}, soy ${booking.customer_name}. Te envío el comprobante de pago de mi reserva ` +
      `${formatCode(booking.code)}: ${booking.service.name}, ${when(booking, timeZone)}.` +
      (price ? ` Monto: ${price}.` : "") +
      (payWith && payWith !== "other" ? ` Pagué por ${PAY_WITH_LABEL[payWith]}.` : ""),
  );
}

/** Share the public business page without including any booking details. */
export function shareLink(booking: BookingDetails, _timeZone: string, origin: string): string {
  const message = `${booking.business.name} · ${origin}/${booking.business.slug}`;
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
