import type { CoinTransaction } from "./storyboard-types.js";

export const coinMarker = "{{coins}}";
type Action = CoinTransaction["operation"];
const guidance: Record<Action, string[]> = {
  set: [
    "Write the opening balance at the top of a page in your notebook.",
    "This gives you a starting point for checking each transaction in the example.",
    "Keep a separate column for the amount available after each step.",
    "Use the date to keep entries in order when you review them later."
  ],
  add: [
    "A deposit goes into the account.",
    "Put the deposit in its own column so you can see where it came from.",
    "To check your work, subtract that deposit from the result and compare it with the starting amount.",
    "Keep the receipt so you can check the entry later."
  ],
  subtract: [
    "A withdrawal takes money out of the account.",
    "Record the payment beside the reason you made it.",
    "To check your work, add the payment back to the result and compare it with the previous balance.",
    "Check the date on your receipt before recording another payment."
  ],
  multiply: [
    "The factor tells you how many copies of the starting amount to count.",
    "Picture equal groups and count each group once.",
    "Compare the total with the product you calculated in your notebook.",
    "Try drawing a box around each group to make the calculation easier to explain."
  ],
  hold: [
    "Use this pause to check the last entry in your notebook.",
    "Read the amount aloud and compare it with the picture.",
    "A balance is a snapshot of what is available at a particular moment.",
    "Think about how you would explain the record to someone else."
  ]
};

const practice = [
  "Think about a savings goal you would like to reach.",
  "Choose a regular time to review your progress toward that goal.",
  "A written record helps you make decisions without relying on memory.",
  "Decide what to check before making a purchase."
];
const review = [
  "Watch the account as you trace the entries in order.",
  "Start with the opening amount and work through each step.",
  "Check that you counted each transaction only once.",
  "Keep your record so you can explain how you reached the final figure.",
  "Try the same method with a different starting amount."
];
export const teachingPrompts = [
  "Your savings can help you reach your goals.", "Add a note to your journal.",
  "Saving more money can help with a future trip.", "Check your balance regularly.",
  "Long term goals help you decide when to save for a trip.", "Keep the balance.",
  "Saving more money helps you reach your goal.",
  "Learn how to save more money.", "Find out how to save more coins.",
  "Learn more about saving money.", "Read more about your savings.", "Find out more about coins.",
  "One important idea is patience.", "One useful step is to check your balance.",
  "Two friends save for 3 years.", "Keep this balance.", "Watch the account.", "Watch the account closely.",
  "Keeping interest invested increases the balance that earns future interest."
];

// Closed vocabulary shared by drafting and export. Never infer the meaning
// of a model-written financial assertion from a handful of keywords.
export function allowedTemplate(text: string, steps: Pick<CoinTransaction,"operation"|"amount">[]) {
  const parts = text.split(coinMarker);
  if (parts.length !== 2 && parts.length !== steps.length + 1) return false;
  const allowed = new Set([...teachingPrompts, ...review, ...practice]);
  for (const step of steps) {
    if (!step || !Object.hasOwn(guidance, step.operation)) return false;
    for (const sentence of guidance[step.operation]) allowed.add(sentence);
    // Preserve an explicit matching-gift example without inventing a gift
    // when generating guidance for an unrelated multiplication.
    if (step.operation === "multiply" && step.amount === 2) allowed.add("Record the gift in your notebook.");
  }
  return parts.every((part, i) => {
    const step = steps[i-1];
    const lines = part.trim().split(".");
    if (lines.pop() !== "") return false;
    return lines.every((line, j) => {
      const phrase = line.trim();
      if (!phrase || allowed.has(phrase + ".")) return true;
      if (j !== 0 || !step) return false;
      if (phrase === "because your employer matches your savings" || phrase === "because your parents match your savings")
        return step.operation === "multiply" && step.amount === 2;
      return phrase === "for gardening" && step.operation === "add";
    });
  });
}

// Size the teaching text for the existing 60–120 second storyboard budget.
export function guidedTemplate(operation: Action, index: number, count: number, spokenWords: number) {
  let lines = guidance[operation];
  if (operation === "hold") {
    if (index === count - 1) lines = review;
    else if (index % 2 === 0) lines = practice;
  }
  const selected = [coinMarker];
  for (const line of [...lines, ...review]) {
    if (spokenWords >= 180 / count || selected.includes(line)) break;
    selected.push(line);
    spokenWords += line.split(" ").length;
  }
  return selected.join(" ");
}
