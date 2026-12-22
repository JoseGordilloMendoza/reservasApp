// The pictures of "Cómo reservar" (D148), taken from the site as a customer sees it on a phone, with a ring on
// what to touch. Run it again whenever the booking screens change:
//
//   docker compose up -d            (and, once, `python manage.py seed_demo` in the backend)
//   cd tools/tutorial-shots && npm install && npm run shots
//
// It uses the Chrome already installed on the computer, and writes frontend/public/tutorial/paso-1.jpg to paso-4.jpg.
// The ticket is a sample one, answered here, so no booking is ever made.

import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const SITE = process.env.SITE ?? "http://localhost:5173";
const SLUG = process.env.SLUG ?? "canchas-los-andes";
const OUT = new URL("../../frontend/public/tutorial/", import.meta.url);
const VIEW = { width: 390, height: 780 };
// The part of the screen that is kept: as wide as the phone, this tall, around what is touched.
const CLIP = 420;

const SAMPLE = {
  code: "K7M42X",
  status: "pending",
  payment_status: "unpaid",
  payment_instructions: "",
  starts_at: "2026-12-23T23:00:00Z",
  ends_at: "2026-12-24T00:00:00Z",
  expires_at: null,
  business: { name: "Canchas Los Andes", slug: SLUG, address: "Av. Ejército 123, Cayma", maps_url: "", house_rules: "" },
  resource: { id: 1, name: "Cancha 1" },
  service: { id: 1, name: "Alquiler" },
  customer_name: "Rosa Quispe",
  price: "60.00",
  duration_minutes: 60,
  can_cancel: true,
  cancel_deadline: "2026-12-23T11:00:00Z",
  attendance_confirmed: false,
  can_confirm_attendance: false,
};

/** Rings what to touch, then keeps the part of the screen around it. */
async function shoot(page, target, name) {
  await target.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
  await page.waitForTimeout(500);
  const box = await target.boundingBox();
  if (!box) throw new Error(`${name}: nothing to show`);
  // Placed from the page itself: on a phone the visible part of the page can sit lower than the page measures.
  await target.evaluate((element) => {
    document.getElementById("tutorial-ring")?.remove();
    const { left, top, width, height } = element.getBoundingClientRect();
    const ring = document.createElement("div");
    ring.id = "tutorial-ring";
    Object.assign(ring.style, {
      position: "absolute", left: `${left + scrollX - 6}px`, top: `${top + scrollY - 6}px`,
      width: `${width + 12}px`, height: `${height + 12}px`,
      border: "4px solid #f2872c", borderRadius: "16px", boxShadow: "0 0 0 6px rgba(242,135,44,.25)",
      pointerEvents: "none", zIndex: "2147483647",
    });
    document.body.append(ring);
  });
  const top = Math.max(0, Math.min(VIEW.height - CLIP, box.y + box.height / 2 - CLIP / 2));
  await page.screenshot({ path: new URL(`${name}.jpg`, OUT).pathname.replace(/^\/([A-Z]:)/, "$1"), type: "jpeg", quality: 82, clip: { x: 0, y: top, width: VIEW.width, height: CLIP } });
  await page.evaluate(() => document.getElementById("tutorial-ring")?.remove());
  console.log(`${name}.jpg`);
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const context = await browser.newContext({
  viewport: VIEW, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce",
  locale: "es-PE", timezoneId: "America/Lima",
});
await context.addInitScript(() => localStorage.setItem("mireserva.theme", "light"));
const page = await context.newPage();
await page.route(/\/public\/bookings\/ejemplo\//, (route) => route.fulfill({ json: SAMPLE }));

try {
  // 1. The service, on the business's page. The bar at the bottom would cover it, so it is hidden for the picture.
  await page.goto(`${SITE}/${SLUG}`);
  const bar = await page.addStyleTag({ content: "body > .fixed.bottom-0 { display: none !important; }" });
  // The button on the service itself, not the bar at the bottom of the page.
  const book = page.locator("main").getByRole("button", { name: /^(Reservar |Elegir día y hora)/ }).first();
  await book.waitFor();
  await page.waitForTimeout(800);
  await shoot(page, book, "paso-1");
  await bar.evaluate((style) => style.remove());

  // 2. The time: the first free one of the day.
  await book.click();
  const free = page.locator("[role=dialog] button:not([disabled])").filter({ hasText: /^\s*\d{1,2}:\d{2}/ }).first();
  await free.waitFor();
  await page.waitForTimeout(600);
  await shoot(page, free, "paso-2");

  // 3. Name and phone, with a sample filled in.
  await free.click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Tu nombre").fill("Rosa Quispe");
  await page.getByLabel("Tu celular").fill("987 654 321");
  await page.waitForTimeout(400);
  await shoot(page, page.getByRole("button", { name: /^Reservar/ }).last(), "paso-3");

  // 4. The ticket, with its code.
  await page.goto(`${SITE}/${SLUG}/reserva/ejemplo`);
  const code = page.getByText("K7M-42X", { exact: true });
  await code.waitFor();
  // The business's own data arrives after the ticket and moves it down a little: wait for it to settle.
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(800);
  await shoot(page, code, "paso-4");
} finally {
  await browser.close();
}
