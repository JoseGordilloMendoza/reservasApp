import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { STEPS } from "../components/HowToBook";
import { BUSINESS, mockApi, renderApp } from "../test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

function home() {
  mockApi({ "GET /public/directory/": { status: 200, body: { results: [] } } });
  renderApp("/");
}

describe("how to book (D148)", () => {
  it("opens from the question mark beside the theme button and walks through every step", async () => {
    const user = userEvent.setup();
    home();

    await user.click(screen.getByRole("button", { name: "Cómo reservar" }));
    const dialog = screen.getByRole("dialog", { name: STEPS[0]!.title });
    expect(dialog).toHaveTextContent(`1 de ${STEPS.length}`);

    for (const step of STEPS.slice(1)) {
      await user.click(within(dialog).getByRole("button", { name: "Siguiente" }));
      expect(within(dialog).getByRole("heading", { name: step.title })).toBeInTheDocument();
    }

    await user.click(within(dialog).getByRole("button", { name: "Entendido" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cómo reservar" })).toHaveFocus();
  });

  it("moves with the arrow keys, jumps from the dots and closes with Esc", async () => {
    const user = userEvent.setup();
    home();

    await user.click(screen.getByRole("button", { name: "Cómo reservar" }));
    const dialog = within(screen.getByRole("dialog"));
    await user.keyboard("{ArrowRight}");
    expect(dialog.getByRole("heading", { name: STEPS[1]!.title })).toBeInTheDocument();
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(dialog.getByRole("heading", { name: STEPS[0]!.title })).toBeInTheDocument();

    await user.click(dialog.getByRole("button", { name: `Paso 4: ${STEPS[3]!.title}` }));
    expect(dialog.getByRole("heading", { name: STEPS[3]!.title })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("is on a business page too, where a phone shows no header", async () => {
    mockApi({ "GET /public/businesses/canchas-los-andes/": { status: 200, body: BUSINESS } });
    renderApp("/canchas-los-andes");

    expect(await screen.findAllByRole("button", { name: "Cómo reservar" })).not.toHaveLength(0);
  });
});

describe("the guide to share (D148)", () => {
  it("has its own address, with every step and a way to send it by WhatsApp", async () => {
    renderApp("/como-reservar");

    expect(await screen.findByRole("heading", { level: 1, name: "Cómo reservar" })).toBeInTheDocument();
    for (const [index, step] of STEPS.entries()) {
      expect(screen.getByRole("heading", { level: 2, name: `Paso ${index + 1}: ${step.title}` })).toBeInTheDocument();
    }
    const share = screen.getByRole("link", { name: "Compartir esta guía" });
    expect(decodeURIComponent(share.getAttribute("href") ?? "")).toContain("/como-reservar");
  });

  it("is a step away from the question mark", async () => {
    const user = userEvent.setup();
    home();

    await user.click(screen.getByRole("button", { name: "Cómo reservar" }));
    await user.click(screen.getByRole("link", { name: "Ver la guía completa para compartir" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Cómo reservar" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
