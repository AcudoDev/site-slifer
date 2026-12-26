import { expect, test } from "@playwright/test";
import { typo } from "../src/scripts/texte";

test("un grand nombre ne se coupe pas en fin de ligne", () => {
  expect(typo("1 500 000 €")).toBe("1\u202f500\u202f000\u00a0€");
  expect(typo("de 2 500 € à 12 000 €")).toBe("de 2\u202f500\u00a0€ à 12\u202f000\u00a0€");
});
