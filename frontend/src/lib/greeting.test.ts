import { expect, test } from "vitest";

import { greet, greeting } from "./greeting";

const at = (hour: number, minute = 0) => new Date(2026, 11, 21, hour, minute);

test("the greeting follows the hour of the day", () => {
  expect(greeting(at(5))).toBe("Buenos días");
  expect(greeting(at(11, 59))).toBe("Buenos días");
  expect(greeting(at(12))).toBe("Buenas tardes");
  expect(greeting(at(18, 59))).toBe("Buenas tardes");
  expect(greeting(at(19))).toBe("Buenas noches");
  expect(greeting(at(0))).toBe("Buenas noches");
  expect(greeting(at(4, 59))).toBe("Buenas noches");
});

test("it carries the name when there is one", () => {
  expect(greet("Rosa", at(9))).toBe("Buenos días, Rosa");
  expect(greet("", at(15))).toBe("Buenas tardes");
  expect(greet(null, at(21))).toBe("Buenas noches");
});
