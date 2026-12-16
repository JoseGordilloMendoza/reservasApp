import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import { DateStrip } from "./DateStrip";

it("shows queried days, disables unavailable dates and browses into the next month", async () => {
  const days = ["2030-01-30", "2030-01-31", "2030-02-01"];
  const onSelect = vi.fn();
  render(<DateStrip days={days} available={new Set([days[0]!, days[2]!])} selected={days[0]!} onSelect={onSelect} />);
  const user = userEvent.setup();

  expect(screen.getByText("Enero de 2030")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /30 de enero/ })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: /31 de enero.*sin horarios/ })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Mes siguiente" }));
  await user.click(screen.getByRole("button", { name: /\b1 de febrero/ }));
  expect(onSelect).toHaveBeenCalledWith("2030-02-01");
});
