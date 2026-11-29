// Run with: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { findForbidden, findPersonalInfo } from "./wordfilter.ts";

const LIST = ["shit", "loser", "idiot", "kill yourself", "motherfucker", "ass"];

test("catches disguised words", () => {
  for (const t of ["this is SH1T", "what a l o s e r", "you are a l.o.s.e.r", "shiiiiit book", "ｓｈｉｔ", "k i l l yourself", "ur a motherfuckerlol", "Kill   Yourself"]) {
    assert.ok(findForbidden(t, LIST), t);
  }
});

test("doesn't flag ordinary words that contain a listed word", () => {
  for (const t of ["A classic adventure with a great passage about a glass castle", "I loved it", "Shitake mushrooms? No, Stanley digs holes", "Mr. Fox outwits the farmers"]) {
    assert.equal(findForbidden(t, LIST), null, t);
  }
});

test("personal info", () => {
  assert.equal(findPersonalInfo("email me at kid@example.com"), "email address");
  assert.equal(findPersonalInfo("go to www.example.com"), "link");
  assert.equal(findPersonalInfo("call 07700 900123"), "phone number");
  assert.equal(findPersonalInfo("follow @bookfan_12"), "social handle");
  assert.equal(findPersonalInfo("I read 3 chapters in 2 days"), null);
});
