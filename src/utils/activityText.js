/*
  Builds the texts of a "range" bill activity (the slider) from the template
  strings in modules.js. See the comment at the top of modules.js for the
  placeholders {value}, {n} and the figure names.
*/

// 1200 -> "$1,200"
function formatMoney(amount) {
  return `$${amount.toLocaleString("en-US")}`;
}

// The slider value as the learner reads it, e.g. "$2,000" or "3 months"
function formatSliderValue(n, format) {
  if (format === "money") return formatMoney(n);
  if (format === "months") return `${n} ${n === 1 ? "month" : "months"}`;
  return String(n);
}

// Replaces every {name} in the text with the matching value. Unknown names are left as they are
function fillTemplate(text, values) {
  return text.replace(/\{(\w+)\}/g, (match, name) => (name in values ? values[name] : match));
}

// The placeholder names used in a text, e.g. "{value} and {fees}" -> ["value", "fees"]
export function templateNames(text) {
  return [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
}

// Everything the slider shows and sends to the coach for slider value n
export function readRange(activity, n) {
  const values = { n: String(n), value: formatSliderValue(n, activity.slider.format) };
  for (const [name, perStep] of Object.entries(activity.figures ?? {})) {
    values[name] = formatMoney(n * perStep);
  }
  const question = n === 0 && activity.questionAtZero ? activity.questionAtZero : activity.question;
  return {
    value: values.value,
    amounts: activity.amounts.map((item) => ({ label: item.label, amount: fillTemplate(item.amount, values) })),
    evidence: fillTemplate(activity.evidence, values),
    question: fillTemplate(question, values),
  };
}
