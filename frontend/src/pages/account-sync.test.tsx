import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { currentAccount, startSession } from "../lib/customerSession";
import { listFavorites } from "../lib/favorites";
import { mockApi, renderApp } from "../test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the account kept current on this device (D130)", () => {
  it("brings in what changed on another phone when the site opens", async () => {
    startSession("session-1", { name: "Rosa", email: "rosa@gmail.com", phone: "", favorites: [] });
    mockApi({
      "GET /public/directory/": { status: 200, body: { results: [] } },
      "GET /public/me/": {
        status: 200,
        body: {
          name: "Rosa",
          email: "rosa@gmail.com",
          phone: "+51987654321",
          favorites: [
            { slug: "spa-luna", name: "Spa Luna", accent: "rose", business_type: "generic", category: "spa", address: "", logo_url: null },
          ],
        },
      },
    });
    renderApp("/");

    await waitFor(() => expect(currentAccount()?.phone).toBe("+51987654321"));
    expect(listFavorites().map((item) => item.slug)).toEqual(["spa-luna"]);
  });

  it("asks nothing when nobody is signed in", async () => {
    const api = mockApi({ "GET /public/directory/": { status: 200, body: { results: [] } } });
    renderApp("/");

    await waitFor(() => expect(api.calls.some((call) => call.path === "/public/directory/")).toBe(true));
    expect(api.calls.some((call) => call.path === "/public/me/")).toBe(false);
  });
});
