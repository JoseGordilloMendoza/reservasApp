import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";

import { addDays, todayKey } from "../../lib/dates";
import { zonedToUtc } from "../../lib/time";
import { page, panelBooking, renderApp, signedInRoutes, TZ } from "../../test/helpers";

it("shows bookings that started yesterday, applies general blocks, and prefills a free interval", async () => {
  const date = todayKey(TZ);
  const start = zonedToUtc(date, "14:00", TZ).toISOString();
  const end = zonedToUtc(date, "15:00", TZ).toISOString();
  const first = { id: 1, name: "Cancha 1", is_active: true, position: 0 };
  const second = { id: 2, name: "Cancha 2", is_active: true, position: 1 };
  const service = { id: 11, resource: first, name: "Fútbol", duration_minutes: 60, reference_price: "60", is_active: true };
  signedInRoutes({
    "GET /panel/bookings/": { status: 200, body: page([panelBooking({
      id: 9, resource: first, service, status: "confirmed",
      starts_at: zonedToUtc(addDays(date, -1), "23:30", TZ).toISOString(),
      ends_at: zonedToUtc(date, "00:30", TZ).toISOString(),
    })]) },
    "GET /panel/blocks/": { status: 200, body: page([{ id: 5, resource: null, reason: "Mantenimiento", starts_at: end, ends_at: zonedToUtc(date, "17:00", TZ).toISOString() }]) },
    "GET /panel/resources/": { status: 200, body: page([first, second]) },
    "GET /panel/services/": { status: 200, body: page([service]) },
    "GET /public/businesses/canchas-los-andes/availability/": { status: 200, body: { timezone: TZ, slots: [{ starts_at: start, ends_at: end }] } },
  });
  renderApp("/panel/reservas/agenda");
  const user = userEvent.setup();

  const booking = await screen.findByRole("link", { name: /00:00–00:30.*Fútbol/ });
  expect(booking).toHaveAttribute("href", "/panel/reservas/9");
  expect(await screen.findAllByText("Bloqueo general")).toHaveLength(2);
  await user.selectOptions(screen.getByLabelText("Espacio"), "1");
  expect(screen.getAllByText("Bloqueo general")).toHaveLength(1);
  await user.selectOptions(screen.getByLabelText("Consultar horarios de un servicio"), "11");
  await user.click(await within(screen.getByRole("region", { name: "Horarios disponibles" })).findByRole("link", { name: "14:00–15:00" }));
  expect(await screen.findByLabelText("Día")).toHaveValue(date);
  expect(screen.getByLabelText("Hora")).toHaveValue("14:00");
});
