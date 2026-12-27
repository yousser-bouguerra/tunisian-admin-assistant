# Tunisian Admin Assistant
![CI](https://github.com/yousser-bouguerra/tunisian-admin-assistant/actions/workflows/ci.yml/badge.svg)

RAG assistant for Tunisian passport and travel document procedures, in French and Arabic.

**Stack:** .NET 10, Angular, PostgreSQL + pgvector, Ollama (bge-m3, qwen2.5:3b), Docker

## Run
    docker compose up -d --build
Open http://localhost:4200. The first start downloads the models.

## Quality
    dotnet test tests/Api.Tests
    node scripts/evaluate.js
Latest evaluation score: _add your result_

## Limits
Always check the official source.
