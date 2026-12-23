import { expect, test } from "vitest";
import { unsaid } from "@/domain/assistant";

test("a number or a code the person did not say is found", () => {
  const said = "поменял конденсатор 45/5 мкф и мотор GE-5KCP39, 2 контактора, блок на 3 тонны";
  expect(unsaid("Replaced 45/5 capacitor, 5KCP39 motor, 2 contactors, 3-ton unit", said)).toEqual([]);
  expect(unsaid("Installed a 5-ton Trane XR14 with R-410A", said)).toEqual(["5-ton", "XR14", "R-410A"]);
  expect(unsaid("Replaced the fan motor", "")).toEqual([]);
});
