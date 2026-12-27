const cases = [
  ["Comment renouveler mon passeport en Tunisie ?", "passport-renewal-tn", true],
  ["Je suis à l'étranger, comment renouveler mon passeport ?", "passport-renewal-abroad", true],
  ["كيف أجدد جواز سفري؟", "passport-renewal-tn", true],
  ["أنا مقيم بالخارج، كيف أجدد جواز سفري؟", "passport-renewal-abroad", true],
  ["J'ai perdu mon passeport, que faire ?", "passport-duplicate-tn"],
  ["ضاع جواز سفري، ماذا أفعل؟", "passport-duplicate-tn"],
  ["Comment changer mon passeport ?", "passport-change-tn"],
  ["Je vis à l'étranger et j'ai perdu mon passeport", "passport-duplicate-abroad"],
  ["Quel document de voyage pour le pèlerinage ?", "travel-document-pilgrimage"],
  ["Comment créer une entreprise ?", null],
  ["Quelle est la météo demain ?", null],
];
const arabic = (t) => /[\u0600-\u06FF]/.test(t);

(async () => {
  let passed = 0;
  for (const [question, expected, fees] of cases) {
    const res = await fetch("http://localhost:5080/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });
    const { answer, sources } = await res.json();
    const errors = [];
    if ((sources[0]?.procedureId ?? null) !== expected) errors.push("procedure");
    if (expected && arabic(answer) !== arabic(question)) errors.push("language");
    if (fees && !(answer.includes("25") && answer.includes("80"))) errors.push("fees");
    if (!errors.length) passed++;
    console.log(`${errors.length ? "FAIL " + errors.join(",") : "PASS"} | ${question}`);
  }
  console.log(`\nScore: ${passed}/${cases.length}`);
})();
