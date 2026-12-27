const fs = require("fs");
const path = require("path");
const { Client } = require("pg");

// ===== FILL THESE 3 VALUES from docker-compose.yml =====
const DB_USER = "CHANGE_ME";
const DB_PASSWORD = "CHANGE_ME";
const DB_NAME = "CHANGE_ME";
// =======================================================

const DATA_DIR = path.join(__dirname, "..", "data", "procedures");
const OLLAMA_URL = (process.env.OLLAMA_URL || "http://localhost:11434") + "/api/embed";
const MODEL = "bge-m3";

const db = new Client({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 5433),
  user: "admin",
  password: "admin123",
  database: "adminassistant",
});

const LABELS = {
  fr: { fees: "Frais", office: "Lieu", time: "Délai" },
  ar: { fees: "المعلوم", office: "المكان", time: "الأجل" },
};

function asText(v) {
  if (!v) return "";
  if (Array.isArray(v)) return v.map((x) => "- " + x).join("\n");
  return String(v);
}

function buildChunks(p) {
  const chunks = [];
  for (const lang of ["fr", "ar"]) {
    const title = p["title_" + lang];
    if (!title) continue;
    const L = LABELS[lang];

    const practical = [
      p.fees?.[lang] && `${L.fees} : ${p.fees[lang]}`,
      p.office?.[lang] && `${L.office} : ${p.office[lang]}`,
      p.processing_time?.[lang] && `${L.time} : ${p.processing_time[lang]}`,
    ]
      .filter(Boolean)
      .join("\n");

    const sections = {
      conditions: asText(p.conditions?.[lang]),
      steps: asText(p.steps?.[lang]),
      documents: asText(p.documents?.[lang]),
      practical,
    };

    for (const [section, text] of Object.entries(sections)) {
      if (!text) continue;
      chunks.push({
        procedure_id: p.id,
        language: lang,
        section,
        content: `${title}\n[${section}]\n${text}`,
        source_url: p.source_url,
        last_verified: p.last_verified,
      });
    }
  }
  return chunks;
}

async function embed(texts) {
  const res = await fetch(OLLAMA_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, input: texts }),
  });
  if (!res.ok) throw new Error("Ollama error: " + (await res.text()));
  const data = await res.json();
  return data.embeddings;
}

async function main() {
  await db.connect();
  await db.query("TRUNCATE procedure_chunks RESTART IDENTITY");

  const files = fs.readdirSync(DATA_DIR).filter((f) => f.endsWith(".json"));
  let total = 0;

  for (const file of files) {
    const raw = fs.readFileSync(path.join(DATA_DIR, file), "utf8").replace(/^\uFEFF/, "");
    const p = JSON.parse(raw);
    const chunks = buildChunks(p);
    const vectors = await embed(chunks.map((c) => c.content));

    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      await db.query(
        `INSERT INTO procedure_chunks
         (procedure_id, language, section, content, source_url, last_verified, embedding)
         VALUES ($1, $2, $3, $4, $5, $6, $7::vector)`,
        [c.procedure_id, c.language, c.section, c.content, c.source_url,
         c.last_verified, "[" + vectors[i].join(",") + "]"]
      );
    }
    total += chunks.length;
    console.log(`${p.id}: ${chunks.length} chunks`);
  }

  console.log(`Done. ${total} chunks saved.`);
  await db.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});