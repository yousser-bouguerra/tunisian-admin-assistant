

# Tunisian Admin Assistant

RAG assistant for Tunisian passport and travel document procedures, in French and Arabic.

## Stack
.NET 10, Angular, PostgreSQL + pgvector, Ollama (bge-m3, qwen2.5:3b), Docker

## Run
```
docker compose up -d
docker exec admin-ollama ollama pull bge-m3
docker exec admin-ollama ollama pull qwen2.5:3b
cd scripts && npm install && node ingest.js && cd ..
dotnet run --project api --urls http://localhost:5080
cd web && npm install && npm start
```

## Limits
Covers passport and travel documents only. Always check the official source.
