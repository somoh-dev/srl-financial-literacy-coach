import { templateNames } from "../utils/activityText.js";

// Pictures that exist for the story heading (see the CSS in src/styles/focus.css)
const ARTS = ["phone", "card"];
// Allowed values and required fields of the bill activities
const ACTIVITY_TYPES = ["flip", "lines", "compare", "allocation", "range"];
const SLIDER_FORMATS = ["money", "months"];
const ROW_FIELDS = ["label", "amount", "note", "action", "evidence", "question"];
const FACE_FIELDS = ["label", "amount", "note", "button", "action", "evidence", "question"];

const isText = (value) => typeof value === "string" && value.trim() !== "";

// Checks the "opening" of a module, returns a list of warnings
function checkOpening(opening, label) {
  const warnings = [];
  if (!isText(opening.line)) warnings.push(`${label}: opening is missing a "line".`);
  if (!Array.isArray(opening.slip) || opening.slip.length === 0) {
    warnings.push(`${label}: opening needs a "slip" list.`);
  } else if (!opening.slip.every((item) => isText(item?.label) && isText(item?.value))) {
    warnings.push(`${label}: every opening slip item needs a "label" and a "value".`);
  }
  return warnings;
}

// Checks the bill activity of one step, returns a list of warnings
function checkActivity(activity, step, stepLabel) {
  const label = `${stepLabel}, activity`;
  const warnings = [];
  if (step.type !== "dialogue") warnings.push(`${label}: activities only work on dialogue steps.`);
  if (!ACTIVITY_TYPES.includes(activity.type)) {
    return [...warnings, `${label} has an unknown type "${activity.type}" (use ${ACTIVITY_TYPES.join(", ")}).`];
  }
  for (const field of ["title", "paper", "tag"]) {
    if (!isText(activity[field])) warnings.push(`${label} is missing "${field}".`);
  }

  // Checks that every item in a list has the given text fields
  const checkItems = (items, fields, name) => {
    items.forEach((item, index) => {
      const missing = fields.filter((field) => !isText(item?.[field]));
      if (missing.length > 0) warnings.push(`${label}, ${name} ${index + 1} is missing ${missing.join(", ")}.`);
    });
  };

  if (activity.type === "flip") {
    if (!Array.isArray(activity.faces) || activity.faces.length !== 2) warnings.push(`${label} needs exactly 2 "faces".`);
    else checkItems(activity.faces, FACE_FIELDS, "face");
  } else if (activity.type === "range") {
    const slider = activity.slider ?? {};
    const numbers = ["min", "max", "step", "start"].every((field) => Number.isFinite(slider[field]));
    if (!isText(slider.label) || !numbers) {
      warnings.push(`${label} needs a "slider" with label, min, max, step and start.`);
    } else if (slider.min >= slider.max || slider.step <= 0 || slider.start < slider.min || slider.start > slider.max) {
      warnings.push(`${label}: the slider needs min < max, a step above 0 and a start between min and max.`);
    }
    if (!SLIDER_FORMATS.includes(slider.format)) warnings.push(`${label}: slider format must be "money" or "months".`);
    const amounts = Array.isArray(activity.amounts) ? activity.amounts : [];
    if (amounts.length === 0) warnings.push(`${label} needs an "amounts" list.`);
    checkItems(amounts, ["label", "amount"], "amount");
    for (const field of ["action", "evidence", "question"]) {
      if (!isText(activity[field])) warnings.push(`${label} is missing "${field}".`);
    }
    // Every {name} must be {value}, {n} or one of the figures
    const known = new Set(["value", "n", ...Object.keys(activity.figures ?? {})]);
    const texts = [activity.evidence, activity.question, activity.questionAtZero, ...amounts.map((item) => item?.amount)];
    for (const name of texts.filter(isText).flatMap(templateNames)) {
      if (!known.has(name)) warnings.push(`${label} uses {${name}}, which is not one of its figures.`);
    }
  } else {
    if (!Array.isArray(activity.rows) || activity.rows.length === 0) warnings.push(`${label} needs a "rows" list.`);
    else checkItems(activity.rows, ROW_FIELDS, "row");
    if (activity.type === "allocation" && !isText(activity.headline)) warnings.push(`${label} is missing a "headline".`);
    if (activity.total && !(isText(activity.total.label) && isText(activity.total.amount))) {
      warnings.push(`${label}: "total" needs a label and an amount.`);
    }
  }
  return warnings;
}

/*
  Checks modules.js for common mistakes (missing fields, a correctOptionId that
  matches no option, etc.) and logs them as warnings in the console.
  Only runs in development, see main.jsx.
*/
export function validateModules(modules) {
  const warnings = [];
  const seenIds = new Set();

  if (!Array.isArray(modules) || modules.length === 0) {
    warnings.push("MODULES must be a non-empty array.");
  } else {
    modules.forEach((module, moduleIndex) => {
      const label = `Module #${moduleIndex + 1} ("${module?.title ?? module?.id ?? "untitled"}")`;

      if (!module?.id) warnings.push(`${label} is missing an "id".`);
      else if (seenIds.has(module.id)) warnings.push(`${label} reuses the id "${module.id}".`);
      seenIds.add(module?.id);

      if (!module?.title) warnings.push(`${label} is missing a "title".`);
      if (!module?.welcomeMessage) warnings.push(`${label} is missing a "welcomeMessage".`);
      if (!module?.storyTitle) warnings.push(`${label} is missing a "storyTitle".`);
      if (module?.art && !ARTS.includes(module.art)) {
        warnings.push(`${label} has an unknown art "${module.art}" (use ${ARTS.map((art) => `"${art}"`).join(" or ")}).`);
      }
      if (module?.opening) warnings.push(...checkOpening(module.opening, label));

      const keyTerms = Array.isArray(module?.keyTerms) ? module.keyTerms : [];
      if (keyTerms.length === 0) warnings.push(`${label} has no "keyTerms".`);

      const steps = Array.isArray(module?.steps) ? module.steps : [];
      if (steps.length === 0) warnings.push(`${label} has no "steps".`);

      // Check every step of the module
      steps.forEach((step, stepIndex) => {
        const stepLabel = `${label}, step ${stepIndex + 1}`;
        if (step?.type === "dialogue") {
          if (!step.speaker) warnings.push(`${stepLabel} is missing a "speaker".`);
          if (!step.text) warnings.push(`${stepLabel} is missing "text".`);
        } else if (step?.type === "quiz") {
          const optionIds = (step.options ?? []).map((option) => option.id);
          if (!step.question) warnings.push(`${stepLabel} is missing a "question".`);
          if (optionIds.length < 2) warnings.push(`${stepLabel} needs at least 2 options.`);
          if (!optionIds.includes(step.correctOptionId)) {
            warnings.push(`${stepLabel}: correctOptionId "${step.correctOptionId}" does not match any option id.`);
          }
          if (step.relatedTerm && !keyTerms.includes(step.relatedTerm)) {
            warnings.push(`${stepLabel}: relatedTerm "${step.relatedTerm}" is not one of the module's keyTerms.`);
          }
        } else {
          warnings.push(`${stepLabel} has an unknown type "${step?.type}" (use "dialogue" or "quiz").`);
        }
        if (step?.activity) warnings.push(...checkActivity(step.activity, step, stepLabel));
      });
    });
  }

  warnings.forEach((warning) => console.warn(`[modules.js] ${warning}`));
  return warnings;
}
