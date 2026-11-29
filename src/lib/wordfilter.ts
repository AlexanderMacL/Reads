// Pure text-matching helpers for content screening (no server imports, so they can be unit tested).

// ---------- Normalisation: defeats common disguises like "Sh1t", "f.u.c.k", "fuuuck", "ｆｕｃｋ" ----------

const LEET: Record<string, string> = {
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "9": "g",
  "@": "a", "$": "s", "!": "i", "|": "i", "+": "t", "€": "e", "£": "l",
};

function normalise(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip accents
    .replace(/[​-‍﻿]/g, "") // zero-width characters
    .toLowerCase()
    .replace(/[0-9@$!|+€£]/g, (c) => LEET[c] ?? c);
}

const collapse = (s: string) => s.replace(/(.)\1+/g, "$1");

/**
 * Words, plus "runs" of spaced-out single letters ("f u c k", "l.o.s.e.r") joined back together,
 * plus a "merged" word list where each run counts as one word.
 */
function analyse(text: string): { words: string[]; runs: string[]; merged: string[] } {
  const raw = normalise(text).split(/[^a-z]+/).filter(Boolean);
  const runs: string[] = [];
  const merged: string[] = [];
  let run = "";
  const flush = () => {
    if (run.length > 2) runs.push(collapse(run));
    if (run) merged.push(collapse(run));
    run = "";
  };
  for (const t of raw) {
    if (t.length === 1) run += t;
    else {
      flush();
      merged.push(collapse(t));
    }
  }
  flush();
  return { words: raw.map(collapse), runs, merged };
}

export function findForbidden(text: string, words: string[]): string | null {
  const { words: toks, runs, merged } = analyse(text);
  const tokenSet = new Set(toks);
  const joined = ` ${toks.join(" ")} `;
  const joinedMerged = ` ${merged.join(" ")} `;
  const squashed = toks.join("");
  for (const w of words) {
    const entry = analyse(w).words;
    if (entry.length === 0) continue;
    if (entry.length === 1) {
      const e = entry[0];
      if (tokenSet.has(e)) return w;
      // Spaced-out letters are deliberate disguise, so match inside them ("you are a l o s e r").
      if (e.length >= 3 && runs.some((r) => r.includes(e))) return w;
      // Long words hidden inside run-together text ("ufuckingidiot").
      if (e.length >= 6 && squashed.includes(e)) return w;
    } else {
      const phrase = ` ${entry.join(" ")} `;
      if (joined.includes(phrase) || joinedMerged.includes(phrase) || runs.some((r) => r.includes(entry.join("")))) return w;
    }
  }
  return null;
}


// ---------- Personal information & links ----------

const PII_PATTERNS: [string, RegExp][] = [
  ["email address", /[^\s@]+@[^\s@]+\.[a-z]{2,}/i],
  ["link", /(https?:\/\/|www\.)|\b[a-z0-9-]+\.(com|net|org|co|uk|io|gg|me|tv|app|xyz|ly|ru)\b/i],
  ["phone number", /(\d[\s\-().]*){7,}/],
  ["social handle", /(^|\s)@[a-z0-9_.]{2,}/i],
];

export function findPersonalInfo(text: string): string | null {
  for (const [label, re] of PII_PATTERNS) if (re.test(text)) return label;
  return null;
}
