const { Client } = require("pg");

// ===== SAME VALUES as in ingest.js =====
const DB_USER = "admin";
const DB_PASSWORD = "PUT_THE_PASSWORD_HERE";
const DB_NAME = "adminassistant";
// =======================================

const OLLAMA_URL = "http://localhost:11434/api/embed";
const MODEL = "bge-m3";

const question = process.argv[2];
if (!question) {
  console.log('Usage: node search.js "your question"');
  process.exit(1);
}

async function main() {
  const res = await fetch(OLLAMA_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, input: [question] }),
  });
  const { embeddings } = await res.json();
  const vector = "[" + embeddings[0].join(",") + "]";

  const db = new Client({
    host: "localhost",
    port: 5433,
    user: "admin",
    password: process.env.ADMIN_DB_PASSWORD || "admin123",
    database: "adminassistant",
  });
  await db.connect();

  const { rows } = await db.query(
    `SELECT procedure_id, language, section, content, source_url,
            1 - (embedding <=> $1::vector) AS score
     FROM procedure_chunks
     ORDER BY embedding <=> $1::vector
     LIMIT 5`,
    [vector]
  );

  for (const r of rows) {
    console.log(`\n[${r.score.toFixed(3)}] ${r.procedure_id} | ${r.language} | ${r.section}`);
    console.log(r.content.slice(0, 200).replace(/\n/g, " | "));
    console.log(r.source_url);
  }
  await db.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});