export type MessageKind = "today" | "starting" | "task" | "reminder";

export type MessageData = {
  sessionTitle: string;
  when: string;
  url: string;
  taskTitle?: string;
  due?: string;
};

/** The WhatsApp texts, word for word as the plan gives them. */
export function buildMessage(kind: MessageKind, data: MessageData): string {
  const { sessionTitle, when, url, taskTitle = "", due = "" } = data;
  const lines = {
    today: [`السيشن النهاردة: ${sessionTitle}`, `الميعاد: ${when}`, "لينك الميتينج والماتيريال هنا:", url],
    starting: ["بدأنا السيشن، ادخلوا من هنا:", url],
    task: [`التاسك نزل: ${taskTitle}`, `آخر ميعاد: ${due}`, "التسليم من هنا:", url],
    reminder: [`فاكرين التاسك؟ ${taskTitle}`, `آخر ميعاد: ${due}`, "اللي لسه ماسلمش يسلم من هنا:", url],
  };
  return lines[kind].join("\n");
}
