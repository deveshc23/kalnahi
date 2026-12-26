/**
 * What the three sample tasks say they were made from. It is also how they are recognised,
 * so samples from before the label existed get one too.
 */
export const SAMPLE_NOTES = {
  refund: "Swiggy cancelled order ORD-99214 10 days ago and ₹2,450 hasn't come back yet. Tired of waiting on chat.",
  bill: "Mummy ka Apollo discharge bill aaya hai — ₹18,450 ka hai aur samajh nahi aa raha extra charges kya hain. Friday dentist call bhi reschedule karna hai.",
  appointment: "Linked follow-up from hospital discharge note — move Friday evening appointment to Monday morning.",
};

const NOTES: ReadonlySet<string> = new Set(Object.values(SAMPLE_NOTES));

/** Did this task come with the app, or is it the person's own? */
export function isSample(task: { originalInputText: string }): boolean {
  return NOTES.has(task.originalInputText);
}
