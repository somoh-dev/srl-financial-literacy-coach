/*
  Summarizes the prompt levels of the learner's chat messages in a module
  (1 = asking for answers, 2 = exploring, 3 = reasoning yourself). Used in the
  module summary and the exported log. Quiz clicks are not included.
*/

// Used in the sentence that describes the learner's journey
const LEVEL_PHRASES = { 1: "asking for answers", 2: "exploring terms", 3: "reasoning yourself" };
// A trend needs at least 4 messages and compares the last 3 with the ones before
const MIN_PROMPTS_FOR_TREND = 4;
const RECENT_WINDOW = 3;

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

// How many messages there are on each level
function countLevels(levels) {
  const counts = { 1: 0, 2: 0, 3: 0 };
  for (const level of levels) counts[level] += 1;
  return counts;
}

// The most common level. If two levels are tied, the higher one wins
function dominantLevel(levels) {
  if (levels.length === 0) return null;
  const counts = countLevels(levels);
  return [3, 2, 1].reduce((best, level) => (counts[level] > counts[best] ? level : best), 3);
}

// "up", "down" or "steady": compares the latest messages with the earlier ones
function computeTrend(levels) {
  if (levels.length < MIN_PROMPTS_FOR_TREND) return null;
  const recent = average(levels.slice(-RECENT_WINDOW));
  const earlier = average(levels.slice(0, -RECENT_WINDOW));
  // A difference smaller than 0.3 counts as steady
  if (recent - earlier > 0.3) return "up";
  if (earlier - recent > 0.3) return "down";
  return "steady";
}

// One sentence about how the learner's questions changed during the module
function describeJourney(levels) {
  if (levels.length === 0) {
    return "You didn't chat with the coach in this module. Next time, try asking about a term or explaining your thinking.";
  }
  if (levels.length < MIN_PROMPTS_FOR_TREND) {
    return `You sent ${levels.length} message${levels.length === 1 ? "" : "s"} to the coach, mostly ${LEVEL_PHRASES[dominantLevel(levels)]}. More conversation gives a clearer picture of how you learn.`;
  }
  // Compare the average level of the first and second half of the messages
  const middle = Math.ceil(levels.length / 2);
  const start = Math.round(average(levels.slice(0, middle)));
  const end = Math.round(average(levels.slice(middle)));
  if (start === end) {
    return end === 3
      ? "You kept reasoning yourself throughout the module. That's exactly how lasting understanding is built."
      : `You were mostly ${LEVEL_PHRASES[end]} throughout. Next time, try explaining your own reasoning with the story's numbers.`;
  }
  return end > start
    ? `You moved from mostly ${LEVEL_PHRASES[start]} to mostly ${LEVEL_PHRASES[end]}. Great progress!`
    : `You started out ${LEVEL_PHRASES[start]} but ended up ${LEVEL_PHRASES[end]}. Try explaining your own reasoning more often.`;
}

// Builds the summary from a module's promptHistory
export function computeLearningProfile(promptHistory) {
  // Only the learner's own chat messages, not quiz clicks
  const entries = promptHistory
    .filter((entry) => entry.trigger === "chat")
    .map((entry) => ({ level: entry.promptLevel, text: entry.userText, timestamp: entry.timestamp }));
  const levels = entries.map((entry) => entry.level);

  return {
    entries,
    total: levels.length,
    counts: countLevels(levels),
    dominant: dominantLevel(levels),
    trend: computeTrend(levels),
    journey: describeJourney(levels),
  };
}
