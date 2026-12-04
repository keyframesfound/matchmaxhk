import { describe, expect, it } from "vitest";

import {
  buildIntakePrompt,
  caseTitle,
  missingFields,
  parentReplies,
  parseInviteButton,
  parseMetaWebhook,
  parseYesNoText,
  sanitiseExtraction,
} from "../../src/features/cases/whatsapp-intake";

const SUBJECTS = ["Math AA SL", "Chemistry", "English"];
const STATIONS = ["Central", "Sha Tin", "Kowloon Tong"];
const TOKEN = "3f2b8a52-6c1e-4f7a-9d1b-2a5c7e9f0b14";

describe("sanitiseExtraction: only values the matcher understands", () => {
  it("keeps exact subjects, stations and enums (case-insensitive)", () => {
    const ai = `Sure! {"subjects":["math aa sl","Chemistry"],"level":"senior secondary","exam_system":"IB","mode":"in_person","district":"sha tin","budget_max_hkd":400}`;
    expect(sanitiseExtraction(ai, SUBJECTS, STATIONS)).toEqual({
      subjects: ["Math AA SL", "Chemistry"],
      level: "Senior secondary",
      examSystem: "IB",
      district: "Sha Tin",
      mode: "in_person",
      budgetMaxHkd: 400,
    });
  });

  it("drops invented subjects, unknown stations and silly budgets", () => {
    const ai = `{"subjects":["Quantum Basket Weaving"],"level":"Year 99","mode":"teleport","district":"Mars","budget_max_hkd":99999}`;
    expect(sanitiseExtraction(ai, SUBJECTS, STATIONS)).toEqual({
      subjects: [],
      level: null,
      examSystem: null,
      district: null,
      mode: null,
      budgetMaxHkd: null,
    });
  });

  it("returns null when the model gave no JSON", () => {
    expect(sanitiseExtraction("I cannot help with that", SUBJECTS, STATIONS)).toBeNull();
    expect(sanitiseExtraction(null, SUBJECTS, STATIONS)).toBeNull();
  });
});

describe("missingFields", () => {
  const full = {
    subjects: ["Chemistry"],
    level: "Primary",
    examSystem: null,
    district: null,
    mode: "online" as const,
    budgetMaxHkd: null,
  };
  it("online needs no area; in person does", () => {
    expect(missingFields(full)).toEqual([]);
    expect(missingFields({ ...full, mode: "in_person" })).toEqual(["district"]);
  });
  it("lists subject, level and mode when absent", () => {
    expect(missingFields({ ...full, subjects: [], level: null, mode: null })).toEqual([
      "subjects",
      "level",
      "mode",
    ]);
  });
});

describe("tutor replies", () => {
  it("reads quick-reply payloads", () => {
    expect(parseInviteButton(`im:yes:${TOKEN}`)).toEqual({ token: TOKEN, interested: true });
    expect(parseInviteButton(`im:no:${TOKEN}`)).toEqual({ token: TOKEN, interested: false });
    expect(parseInviteButton("im:maybe:x")).toBeNull();
  });
  it("reads typed yes / no in English and Cantonese", () => {
    expect(parseYesNoText("YES!")).toBe(true);
    expect(parseYesNoText("有興趣")).toBe(true);
    expect(parseYesNoText("唔得")).toBe(false);
    expect(parseYesNoText("想問下幾錢一堂")).toBeNull();
  });
});

describe("parseMetaWebhook", () => {
  it("extracts text and button messages with the sender name", () => {
    const body = {
      entry: [
        {
          changes: [
            {
              value: {
                contacts: [{ wa_id: "85291234567", profile: { name: "Mrs Chan" } }],
                messages: [
                  {
                    id: "m1",
                    from: "85291234567",
                    type: "text",
                    text: { body: "IB Chem tutor please" },
                  },
                  {
                    id: "m2",
                    from: "85298765432",
                    type: "button",
                    button: { payload: `im:yes:${TOKEN}`, text: "Yes" },
                  },
                  { id: "m3", from: "85291234567", type: "image" },
                ],
                statuses: [{ id: "s1" }],
              },
            },
          ],
        },
      ],
    };
    expect(parseMetaWebhook(body)).toEqual([
      {
        messageId: "m1",
        from: "85291234567",
        name: "Mrs Chan",
        text: "IB Chem tutor please",
        buttonPayload: null,
      },
      {
        messageId: "m2",
        from: "85298765432",
        name: null,
        text: "Yes",
        buttonPayload: `im:yes:${TOKEN}`,
      },
    ]);
  });
  it("ignores junk", () => {
    expect(parseMetaWebhook(null)).toEqual([]);
    expect(parseMetaWebhook({ entry: "x" })).toEqual([]);
  });
});

describe("copy", () => {
  it("prompt lists the allowed vocab", () => {
    const prompt = buildIntakePrompt(SUBJECTS, STATIONS);
    expect(prompt).toContain("Math AA SL | Chemistry | English");
    expect(prompt).toContain("Central | Sha Tin | Kowloon Tong");
  });
  it("title and replies are filled in", () => {
    expect(
      caseTitle({
        subjects: ["Chemistry"],
        level: "Senior secondary",
        examSystem: "IB",
        district: null,
        mode: "online",
        budgetMaxHkd: null,
      }),
    ).toBe("IB Chemistry (Senior secondary)");
    expect(parentReplies.invited("MM-C1234", 3, 12)).toContain("MM-C1234");
  });
});
