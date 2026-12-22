import fs from "node:fs";
import assert from "node:assert/strict";

const sql = fs.readFileSync(
  "supabase/patches/2026-12-02-fix-daily-round-question-order.sql",
  "utf8",
);

const expectedSections = [
  ...Array(5).fill("general"),
  ...Array(5).fill("riddles"),
  ...Array(10).fill("games"),
  ...Array(5).fill("cities"),
];

const seen = new Set();
for (let absoluteIndex = 0; absoluteIndex < 200; absoluteIndex += 1) {
  const roundNumber = Math.floor(absoluteIndex / 25);
  const roundIndex = absoluteIndex % 25;
  const section = expectedSections[roundIndex];
  let order;
  if (section === "general") order = roundNumber * 5 + roundIndex + 1;
  else if (section === "riddles") order = roundNumber * 5 + roundIndex - 4;
  else if (section === "games") order = roundNumber * 10 + roundIndex - 9;
  else order = roundNumber * 5 + roundIndex - 19;

  const key = `${section}:${order}`;
  assert(!seen.has(key), `Duplicate daily question slot: ${key}`);
  seen.add(key);

  const expectedOrder = section === "games"
    ? (roundNumber * 10) + (roundIndex - 9)
    : (roundNumber * 5) + (section === "general"
      ? roundIndex + 1
      : section === "riddles" ? roundIndex - 4 : roundIndex - 19);
  assert.equal(order, expectedOrder, `Unexpected order at index ${absoluteIndex}`);
}

assert.equal(seen.size, 200, "Daily challenge must map exactly 200 unique slots");
for (const section of ["general", "riddles", "games", "cities"]) {
  const orders = [...seen]
    .filter((slot) => slot.startsWith(`${section}:`))
    .map((slot) => Number(slot.split(":")[1]))
    .sort((a, b) => a - b);
  const expectedCount = section === "games" ? 80 : 40;
  assert.equal(orders.length, expectedCount, `Wrong slot count for ${section}`);
  assert.deepEqual(
    orders,
    Array.from({ length: expectedCount }, (_, i) => i + 1),
    `Non-contiguous question order for ${section}`,
  );
}

for (const marker of [
  "v_round_number := v_attempt.current_question_index / 25",
  "(v_round_number * 5) + v_round_index + 1",
  "(v_round_number * 5) + v_round_index - 4",
  "(v_round_number * 10) + v_round_index - 9",
  "(v_round_number * 5) + v_round_index - 19",
]) {
  assert(sql.includes(marker), `SQL patch is missing round mapping marker: ${marker}`);
}

console.log("Daily round mapping checks passed: 200 unique positions across 8 rounds.");
