
const { Client } = require("pg");

// Configuration
const OLLAMA_URL = "http://localhost:11434";
const EMBEDDING_MODEL = "bge-m3";
const LLM_MODEL = "qwen2.5:3b";
const question = process.argv.slice(2).join(" ").trim();

if (!question) {
  console.log('Usage: node answer.js "your question"');
  process.exit(1);
}

// Detect the question language
function detectLanguage(text) {
  return /[\u0600-\u06FF]/.test(text) ? "Arabic" : "French";
}
function detectProcedure(text) {
  const q = text.toLowerCase();

  // Passport duplicate: loss, theft or damage
  if (
    /duplicata|duplicate|perte|perdu|vol|vole|détérioration|deterioration/.test(q) ||
    /ضياع|فقدان|سرقة|تلف|اتلاف/.test(q)
  ) {
    return "passport-duplicate-tn";
  }

  // Passport replacement / change
  if (
    /changement|remplacement|remplacer|modifier/.test(q) ||
    /تغيير|تبديل/.test(q)
  ) {
    return "passport-change-tn";
  }

  // Passport renewal or first application
  if (
    /renouvellement|renouveler|renouveler|première demande|premiere demande|premier passeport/.test(q) ||
    /تجديد|لأول مرة|اول مرة/.test(q)
  ) {
    return "passport-renewal-tn";
  }

  return null;
}
async function main() {
  const language = detectLanguage(question);

  // 1. Generate question embedding
  console.log("Generating embedding with BGE-M3...");

  const embeddingResponse = await fetch(`${OLLAMA_URL}/api/embed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: EMBEDDING_MODEL,
      input: [question],
    }),
  });

  if (!embeddingResponse.ok) {
    throw new Error("BGE-M3 embedding request failed");
  }

  const embeddingData = await embeddingResponse.json();
  const vector = "[" + embeddingData.embeddings[0].join(",") + "]";

  // 2. Retrieve relevant chunks from PostgreSQL
  console.log("Searching PostgreSQL...");

  const db = new Client({
    host: "localhost",
    port: 5433,
    user: "admin",
    password: process.env.ADMIN_DB_PASSWORD || "admin123",
    database: "adminassistant",
  });

  await db.connect();

  try {
  const procedureId = detectProcedure(question);

console.log(
  procedureId
    ? `Detected procedure: ${procedureId}`
    : "No specific procedure detected. Searching all procedures..."
);

const { rows } = await db.query(
  `SELECT procedure_id, language, section, content, source_url,
          1 - (embedding <=> $1::vector) AS score
   FROM procedure_chunks
   WHERE ($2::text IS NULL OR procedure_id = $2)
   ORDER BY embedding <=> $1::vector
   LIMIT 5`,
  [vector, procedureId]
);
    if (rows.length === 0) {
      console.log("No relevant administrative documents found.");
      return;
    }

    // 3. Prepare context for Llama
    const context = rows.map((row, index) =>
      `[Document ${index + 1}]
Procedure: ${row.procedure_id}
Language: ${row.language}
Section: ${row.section}
Content: ${row.content}`
    ).join("\n\n");

    const sources = [...new Set(rows.map(row => row.source_url))];

    const sourceList = sources
      .map((url, index) => `[${index + 1}] ${url}`)
      .join("\n");

    // 4. Generate grounded answer with Llama
    console.log("Generating answer with Llama 3.2...\n");

    const prompt = `
You are a Tunisian administrative assistant.

USER QUESTION:
${question}

RETRIEVED OFFICIAL DOCUMENTS:
${context}

STRICT RULES:
1. Answer ONLY using the retrieved documents.
2. Respond entirely in ${language}.
3. Never mix Arabic, French, or English.
4. Do not invent administrative procedures, documents, fees, or deadlines.
5. If the documents do not contain enough information, clearly say so.
6. Give a clear and organized answer.
7. Do not invent source URLs.

ANSWER:
`;

    const llmResponse = await fetch(`${OLLAMA_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: LLM_MODEL,
        prompt,
        stream: false,
        options: {
          temperature: 0.2
        }
      }),
    });

 if (!llmResponse.ok) {
  const errorDetails = await llmResponse.text();
  throw new Error(
    `Llama error (${llmResponse.status}): ${errorDetails}`
  );
}
    const result = await llmResponse.json();

    // 5. Display answer and sources
    console.log("========== ADMINISTRATIVE ANSWER ==========\n");
    console.log(result.response);

    console.log("\n========== OFFICIAL SOURCES ==========\n");
    console.log(sourceList);

  } finally {
    await db.end();
  }
}

main().catch(error => {
  console.error("Error:", error.message);
  process.exit(1);
});
