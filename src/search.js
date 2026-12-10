// Small, inspectable retrieval index. Quotes are copied directly from the record.
const groups = {
  tote: ["bag", "tote", "shopper", "carryall"],
  headphones: ["headphones", "headset", "earphones", "headphone", "cans"],
  bottle: ["flask", "bottle", "thermos"],
  notebook: ["notebook", "journal", "notepad", "diary"],
  umbrella: ["umbrella", "parasol", "brolly"],
  wallet: ["wallet", "billfold", "purse"],
  navy: ["navy", "navyblue"],
  green: ["green", "forest", "olive"],
  orange: ["amber", "orange"],
  burgundy: ["burgundy", "maroon", "wine"],
  tan: ["tan", "beige"],
  metal: ["steel", "metal", "metallic", "stainless"],
  cafe: ["cafe", "coffee"],
  gym: ["gym", "fitness"],
  library: ["library", "lib"],
  headband: ["headband", "head-band"],
};
const ignored = new Set(
  "a an and at as was with the it its from to left lost my me somewhere near outside in is i on found of last please for that had did by think has around saw where do you can what any probably just something stuff item".split(
    " ",
  ),
);
const aliases = new Map(
  Object.entries(groups).flatMap(([key, words]) => words.map((w) => [w, key])),
);
const types = new Set([
  "tote",
  "headphones",
  "bottle",
  "notebook",
  "umbrella",
  "wallet",
]);
const colors = new Set([
  "black",
  "white",
  "blue",
  "navy",
  "silver",
  "tan",
  "green",
  "burgundy",
  "orange",
  "red",
  "yellow",
  "pink",
  "purple",
]);
export function words(s) {
  return (
    s
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .match(/[a-z0-9]+/g) || []
  ).filter((w) => !ignored.has(w));
}
const canonical = (s) => new Set(words(s).map((w) => aliases.get(w) || w));
export function retrieve(query, records) {
  const negative = new Set();
  const cleaned = query.replace(
    /(?:wasn['’]t|was not|isn['’]t|not|never)\s+(?:a\s+)?([a-z]+)/gi,
    (phrase, word) => {
      const term = aliases.get(word.toLowerCase()) || word.toLowerCase();
      if (!colors.has(term)) return phrase;
      negative.add(term);
      return "";
    },
  );
  const q = canonical(cleaned),
    requested = [...q].filter((t) => types.has(t)),
    hues = [...q].filter((t) => colors.has(t));
  const ranked = records
    .map((r) => {
      const title = canonical(r.title),
        place = canonical(r.location),
        details = canonical(r.description);
      const hit = [...q].filter(
        (t) => title.has(t) || place.has(t) || details.has(t),
      );
      const typeMatch = requested.some((t) => title.has(t) || details.has(t));
      const negated = [...negative].some((t) => title.has(t));
      const colorConflict =
        hues.length && !hues.some((t) => title.has(t) || details.has(t));
      const score = hit.reduce(
        (n, t) =>
          n + (types.has(t) ? 5 : place.has(t) ? 2.5 : title.has(t) ? 3 : 1.5),
        0,
      );
      return {
        r,
        score,
        hit,
        typeMatch,
        excluded: (requested.length && !typeMatch) || colorConflict || negated,
      };
    })
    .filter((x) => !x.excluded && x.score > 0)
    .sort((a, b) => b.score - a.score || b.r.date.localeCompare(a.r.date));
  const first = ranked[0];
  if (!first)
    return {
      state: q.size < 1 ? "clarify" : "none",
      question: q.size < 1 ? "What kind of item did you lose?" : null,
      candidates: [],
    };
  const evidence = canonical(first.r.title + " " + first.r.description);
  const objectEvidence = first.hit.some(
    (t) => evidence.has(t) && !colors.has(t),
  );
  if (!requested.length && !objectEvidence) {
    const place = canonical(first.r.location);
    const unknown = [...q].filter((t) => !colors.has(t) && !place.has(t));
    if (unknown.length)
      return { state: "none", question: null, candidates: [] };
  }
  if (
    (!requested.length &&
      first.hit.length < 2 &&
      !first.hit.some(
        (t) => canonical(first.r.title).has(t) && !colors.has(t),
      )) ||
    (ranked[1] && first.score - ranked[1].score < 1.1 && first.hit.length < 3)
  ) {
    return {
      state: "clarify",
      question: requested.length
        ? "What color was it, or where did you last have it?"
        : "What kind of item was it, and do you remember its color?",
      candidates: [],
    };
  }
  const candidates = ranked
    .filter((x) => x.score >= Math.max(3, first.score * 0.65))
    .slice(0, 3)
    .map(({ r, hit }) => ({
      id: r.id,
      title: r.title,
      quote: r.description,
      location: r.location,
      date: r.date,
      terms: hit,
    }));
  return {
    state: candidates.length ? "matches" : "none",
    question: null,
    candidates,
  };
}
