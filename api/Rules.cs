public static class Rules
{
    private static readonly string[] AbroadWords =
        { "étranger", "etranger", "ambassade", "consulat", "خارج", "سفارة", "السفارة", "قنصلية", "القنصلية" };

    public static string Language(string question) =>
        question.Any(c => c >= '\u0600' && c <= '\u06FF') ? "ar" : "fr";

    public static string ChooseProcedure(string best, string question) =>
        AbroadWords.Any(w => question.Contains(w, StringComparison.OrdinalIgnoreCase))
            ? best.Replace("-tn", "-abroad")
            : best.Replace("-abroad", "-tn");

    public static bool IsRelevant(double score) => score >= 0.45;
}
