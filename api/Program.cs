using System.Text;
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
//chatgpt```csharp
// Diagnostic : afficher les passages récupérés
Console.WriteLine("\n========== RAG DEBUG ==========");
Console.WriteLine($"Question : {req.Question}");
Console.WriteLine($"Nombre de passages récupérés : {chunks.Count}");

foreach (var chunk in chunks)
{
    Console.WriteLine($"\nProcedure : {chunk.ProcedureId}");
    Console.WriteLine($"Section   : {chunk.Section}");
    Console.WriteLine($"Score     : {chunk.Score:F4}");
    Console.WriteLine($"Source    : {chunk.SourceUrl}");
    Console.WriteLine($"Contenu   : {chunk.Content}");
}

Console.WriteLine("========== END RAG DEBUG ==========\n");
    // 3. If nothing relevant, do not guess
    if (chunks.Count == 0 || chunks[0].Score < 0.45)
        return Results.Ok(new AskResponse(
            "Je n'ai pas trouvé cette information. Vérifiez sur le site officiel. / لم أجد هذه المعلومة، يرجى التحقق من الموقع الرسمي.",
            new List<SourceInfo>(), null));

    // 4. Build the prompt
    var context = string.Join("\n\n---\n\n", chunks.Select(c => c.Content));
    var system =
        "You are an assistant for Tunisian administrative procedures. " +
        "Answer ONLY using the CONTEXT below. Never invent fees, documents or delays. " +
        "The context may contain several variants of a procedure (for example residents in Tunisia vs residents abroad, renewal vs change vs duplicate). " +
        "Never mix variants. If the question does not say which variant applies, present each relevant variant separately with its own fees, then ask the user which one applies. " +
        "If the context does not contain the answer, say you do not know and suggest checking the official website. " +
        "Reply in the same language as the user's question (Arabic, French or English). Be concise and use short lists.";
    var user = $"CONTEXT:\n{context}\n\nQUESTION: {req.Question}";

    var chatRes = await http.PostAsJsonAsync($"{ollama}/api/chat", new
    {
        model = chatModel,
        stream = false,
        messages = new object[]
        {
            new { role = "system", content = system },
            new { role = "user", content = user }
        }
    });
    var chatJson = await chatRes.Content.ReadFromJsonAsync<JsonElement>();
    var answer = chatJson.GetProperty("message").GetProperty("content").GetString() ?? "";

    var sources = chunks.Select(c => new SourceInfo(c.ProcedureId, c.SourceUrl, c.LastVerified))
        .DistinctBy(s => s.ProcedureId).ToList();

    return Results.Ok(new AskResponse(answer, sources, chunks[0].LastVerified));
});

app.Run();

record AskRequest(string Question);
record Chunk(string ProcedureId, string Section, string Content, string SourceUrl, string LastVerified, double Score);
record SourceInfo(string ProcedureId, string SourceUrl, string LastVerified);
record AskResponse(string Answer, List<SourceInfo> Sources, string? LastVerified);