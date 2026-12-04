import { describe, expect, it } from "vitest";

import { parseTutorSheetConfig, phonesFromSheetValues } from "../../src/features/cases/tutor-sheet";

describe("phonesFromSheetValues", () => {
  it("maps tutor codes to WhatsApp numbers, skipping a title row", () => {
    const values = [
      ["MatchMax Master Sheet"],
      ["Name", "Tutor Code", "WhatsApp"],
      ["Candice", "mm-t093", "9123 4567"],
      ["Sophie", "MM-T136", "+61 412 345 678"],
      ["No phone", "MM-T137", ""],
      ["Dup", "MM-T093", "5555 5555"],
    ];
    const map = phonesFromSheetValues(values, "tutor code", "whatsapp");
    expect([...map.entries()]).toEqual([
      ["MM-T093", "85291234567"],
      ["MM-T136", "61412345678"],
    ]);
  });

  it("returns nothing when the headers are not found", () => {
    expect(phonesFromSheetValues([["a", "b"]], "Tutor Code", "WhatsApp").size).toBe(0);
  });
});

describe("parseTutorSheetConfig", () => {
  it("needs all four fields", () => {
    expect(
      parseTutorSheetConfig({
        spreadsheetId: "abc",
        range: "Tutors!A:AZ",
        codeHeader: "Tutor Code",
        phoneHeader: "WhatsApp",
      }),
    ).toEqual({
      spreadsheetId: "abc",
      range: "Tutors!A:AZ",
      codeHeader: "Tutor Code",
      phoneHeader: "WhatsApp",
    });
    expect(parseTutorSheetConfig({ spreadsheetId: "abc" })).toBeNull();
    expect(parseTutorSheetConfig(null)).toBeNull();
  });
});
