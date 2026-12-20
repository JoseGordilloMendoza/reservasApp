import { render } from "@testing-library/react";
import { expect, test } from "vitest";

import { BookScene, FindScene, HeroScene, ShopScene, TicketScene } from "./IsoArt";

/** How far the faces and the floating pieces of a drawing reach. Every scene is made of these two. */
function reach(svg: SVGSVGElement) {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const polygon of svg.querySelectorAll("polygon")) {
    for (const point of polygon.getAttribute("points")!.split(" ")) {
      const [x, y] = point.split(",").map(Number);
      xs.push(x!);
      ys.push(y!);
    }
  }
  for (const piece of svg.querySelectorAll("g[transform]")) {
    const [, x, y] = /translate\((\S+) (\S+)\)/.exec(piece.getAttribute("transform")!)!.map(Number);
    const radius = Number(piece.querySelector("circle[r]")?.getAttribute("r") ?? 9);
    xs.push(x! - radius, x! + radius);
    ys.push(y! - radius, y! + radius);
  }
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

test.each([
  ["hero", HeroScene],
  ["shop", ShopScene],
  ["find", FindScene],
  ["book", BookScene],
  ["ticket", TicketScene],
])("the %s picture is whole and centered in its frame", (_, Scene) => {
  const { container } = render(<Scene />);
  const svg = container.querySelector("svg")!;
  const [x, y, width, height] = svg.getAttribute("viewBox")!.split(" ").map(Number) as [number, number, number, number];
  const { left, right, top, bottom } = reach(svg);

  expect(left).toBeGreaterThanOrEqual(x);
  expect(right).toBeLessThanOrEqual(x + width);
  expect(top).toBeGreaterThanOrEqual(y);
  expect(bottom).toBeLessThanOrEqual(y + height);
  expect(Math.abs((left + right) / 2 - (x + width / 2))).toBeLessThan(1);
  // The three steps share a frame, so the lower ones leave a little more air above.
  expect(Math.abs((top + bottom) / 2 - (y + height / 2))).toBeLessThan(6);
});
