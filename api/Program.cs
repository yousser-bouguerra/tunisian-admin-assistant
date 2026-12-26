using System.Text.Json;
using Npgsql;
using Pgvector;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()));
builder.Services.AddHttpClient();
var app = builder.Build();
app.UseCors();

var connString = builder.Configuration["Db:ConnectionString"]
    ?? "Host=localhost;Port=5433;Username=admin;Password=admin123;Database=adminassistant";
var ollama = builder.Configuration["Ollama:Url"] ?? "http://localhost:11434";
var chatModel = builder.Configuration["Ollama:ChatModel"] ?? "qwen2.5:3b";

app.MapGet("/health", () => "ok");

app.MapPost("/ask", async (AskRequest req, IHttpClientFactory factory) =>
{
    if (string.IsNullOrWhiteSpace(req.Question))
        return Results.BadRequest(new { error = "Question is required" });

    var http = factory.CreateClient();

    // 1. Embed the question
    var embRes = await http.PostAsJsonAsync($"{ollama}/api/embeddings",
        new { model = "bge-m3", prompt = req.Question });
    var embJson = await embRes.Content.ReadFromJsonAsync<JsonElement>();
    var vector = embJson.GetProperty("embedding").EnumerateArray()
        .Select(x => x.GetSingle()).ToArray();

    // 2. Retrieve the closest chunks
    var dsb = new NpgsqlDataSourceBuilder(connString);
    dsb.UseVector();
    await using var ds = dsb.Build();
    await using var cmd = ds.CreateCommand(
        @"SELECT procedure_id, section, content, source_url, last_verified,
                 1 - (embedding <=> $1) AS score
          FROM procedure_chunks
          ORDER BY embedding <=> $1 LIMIT 8");
    cmd.Parameters.AddWithValue(new Vector(vector));

    var chunks = new List<Chunk>();
    await using (var reader = await cmd.ExecuteReaderAsync())
    {
        while (await reader.ReadAsync())
            chunks.Add(new Chunk(reader.GetString(0), reader.GetString(1), reader.GetString(2),
                reader.GetString(3), reader.GetDateTime(4).ToString("yyyy-MM-dd"), reader.GetDouble(5)));
    }

    // 3. If nothing relevant, do not guess
    if (chunks.Count == 0 || chunks[0].Score < 0.45)
        return Results.Ok(new AskResponse(
            "Je n'ai pas trouvé cette information. Vérifiez sur le site officiel. / لم أجد هذه المعلومة، يرجى التحقق من الموقع الرسمي.",
            new List<SourceInfo>(), null));

    // Load every section of the best procedure, in the question's language
    var lang = req.Question.Any(c => c >= '\u0600' && c <= '\u06FF') ? "ar" : "fr";

    await using var full = ds.CreateCommand(
        @"SELECT procedure_id, section, content, source_url, last_verified, 1.0::float8
          FROM procedure_chunks
          WHERE procedure_id = $1 AND language = $2
          ORDER BY id");
    // Tunisia by default, abroad only when the question says so
    string[] abroadWords = { "étranger", "etranger", "ambassade", "consulat", "خارج", "سفارة", "السفارة", "قنصلية", "القنصلية" };
    var abroad = abroadWords.Any(w => req.Question.Contains(w, StringComparison.OrdinalIgnoreCase));
    var best = chunks[0].ProcedureId;
    var procedureId = abroad ? best.Replace("-tn", "-abroad") : best.Replace("-abroad", "-tn");
    full.Parameters.AddWithValue(procedureId);
    full.Parameters.AddWithValue(lang);

    chunks.Clear();
    await using (var r2 = await full.ExecuteReaderAsync())
    {
        while (await r2.ReadAsync())
            chunks.Add(new Chunk(r2.GetString(0), r2.GetString(1), r2.GetString(2),
                r2.GetString(3), r2.GetDateTime(4).ToString("yyyy-MM-dd"), r2.GetDouble(5)));
    }

    // 4. Build the prompt
    var replyLang = lang == "ar" ? "Arabic" : "French";
    // Fees, office and delay are copied from the data, not written by the model
    var practical = chunks.FirstOrDefault(c => c.Section == "practical");
    var context = string.Join("\n\n---\n\n",
        chunks.Where(c => c.Section != "practical").Select(c => c.Content));

    var system =
        "You are an assistant for Tunisian administrative procedures. " +
        "Answer ONLY using the CONTEXT. Never invent fees, documents or delays. " +
        "If the context does not contain the answer, say you do not know. " +
        $"Reply only in {replyLang}. Be concise and use short lists.";

    var user =
        $"CONTEXT:\n{context}\n\n" +
        $"QUESTION: {req.Question}\n\n" +
        $"Write your whole answer in {replyLang} only. " +
        "Copy documents exactly from the CONTEXT. Do not mention fee amounts. Add nothing else.";

    if (req.Stream)
    {
        var documents = chunks.Where(c => c.Section == "documents")
            .SelectMany(c => c.Content.Split('\n'))
            .Where(l => l.StartsWith("- ")).Select(l => l[2..].Trim()).ToList();
        var found = chunks.Select(c => new SourceInfo(c.ProcedureId, c.SourceUrl, c.LastVerified))
            .DistinctBy(s => s.ProcedureId).ToList();

        return Results.Stream(async output =>
        {
            var writer = new StreamWriter(output);
            async Task Send(object data)
            {
                await writer.WriteLineAsync(JsonSerializer.Serialize(data, JsonSerializerOptions.Web));
                await writer.FlushAsync();
            }

            await Send(new { documents, sources = found });

            var message = new HttpRequestMessage(HttpMethod.Post, $"{ollama}/api/chat")
            {
                Content = JsonContent.Create(new
                {
                    model = chatModel,
                    stream = true,
                    options = new { temperature = 0.0 },
                    messages = new object[]
                    {
                        new { role = "system", content = system },
                        new { role = "user", content = user }
                    }
                })
            };
            using var response = await http.SendAsync(message, HttpCompletionOption.ResponseHeadersRead);
            response.EnsureSuccessStatusCode();
            using var reader = new StreamReader(await response.Content.ReadAsStreamAsync());

            while (await reader.ReadLineAsync() is { } line)
            {
                var part = JsonSerializer.Deserialize<JsonElement>(line);
                if (part.TryGetProperty("message", out var m))
                    await Send(new { token = m.GetProperty("content").GetString() });
            }

            if (practical != null)
                await Send(new { token = "\n\n" + practical.Content.Split("[practical]")[1].Trim() });
        }, "application/x-ndjson");
    }

    var chatRes = await http.PostAsJsonAsync($"{ollama}/api/chat", new
    {
        model = chatModel,
        stream = false,
        options = new { temperature = 0.0 },
        messages = new object[]
        {
            new { role = "system", content = system },
            new { role = "user", content = user }
        }
    });
    var chatJson = await chatRes.Content.ReadFromJsonAsync<JsonElement>();
    var answer = chatJson.GetProperty("message").GetProperty("content").GetString() ?? "";

    if (practical != null)
    {
        const string marker = "[practical]";
        var start = practical.Content.IndexOf(marker) + marker.Length;
        answer += "\n\n" + practical.Content[start..].Trim();
    }

    var sources = chunks.Select(c => new SourceInfo(c.ProcedureId, c.SourceUrl, c.LastVerified))
        .DistinctBy(s => s.ProcedureId).ToList();

    return Results.Ok(new AskResponse(answer, sources, chunks[0].LastVerified));
});

app.MapPost("/feedback", async (Feedback f) =>
{
    await using var ds = NpgsqlDataSource.Create(connString);
    await using var cmd = ds.CreateCommand(
        @"CREATE TABLE IF NOT EXISTS feedback (
            id SERIAL PRIMARY KEY, question TEXT, answer TEXT, useful BOOLEAN,
            created_at TIMESTAMPTZ DEFAULT now())");
    await cmd.ExecuteNonQueryAsync();

    await using var insert = ds.CreateCommand(
        "INSERT INTO feedback (question, answer, useful) VALUES ($1, $2, $3)");
    insert.Parameters.AddWithValue(f.Question);
    insert.Parameters.AddWithValue(f.Answer);
    insert.Parameters.AddWithValue(f.Useful);
    await insert.ExecuteNonQueryAsync();
    return Results.Ok();
});

app.Run();

record AskRequest(string Question, bool Stream = false);
record Feedback(string Question, string Answer, bool Useful);
record Chunk(string ProcedureId, string Section, string Content, string SourceUrl, string LastVerified, double Score);
record SourceInfo(string ProcedureId, string SourceUrl, string LastVerified);
record AskResponse(string Answer, List<SourceInfo> Sources, string? LastVerified);