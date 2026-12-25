import { describe, expect, it } from "vitest";
import { buildMessage } from "../../lib/messages";

const data = {
  sessionTitle: "الدوال",
  when: "الأحد 27 ديسمبر 2026، 19:00",
  url: "https://example.com/s/1",
  taskTitle: "تاسك الأسبوع",
  due: "الجمعة 1 يناير 2027، 23:59",
};

describe("buildMessage", () => {
  it("writes the exact texts of the plan", () => {
    expect(buildMessage("today", data)).toBe(
      `السيشن النهاردة: ${data.sessionTitle}\nالميعاد: ${data.when}\nلينك الميتينج والماتيريال هنا:\n${data.url}`
    );
    expect(buildMessage("starting", data)).toBe(`بدأنا السيشن، ادخلوا من هنا:\n${data.url}`);
    expect(buildMessage("task", data)).toBe(
      `التاسك نزل: ${data.taskTitle}\nآخر ميعاد: ${data.due}\nالتسليم من هنا:\n${data.url}`
    );
    expect(buildMessage("reminder", data)).toBe(
      `فاكرين التاسك؟ ${data.taskTitle}\nآخر ميعاد: ${data.due}\nاللي لسه ماسلمش يسلم من هنا:\n${data.url}`
    );
  });
});
