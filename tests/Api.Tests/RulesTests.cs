using Xunit;

public class RulesTests
{
    [Theory]
    [InlineData("Comment renouveler mon passeport ?", "fr")]
    [InlineData("كيف أجدد جواز سفري؟", "ar")]
    public void DetectsLanguage(string q, string expected) => Assert.Equal(expected, Rules.Language(q));

    [Theory]
    [InlineData("Comment renouveler mon passeport ?", "passport-renewal-tn")]
    [InlineData("Je suis à l'étranger", "passport-renewal-abroad")]
    [InlineData("أنا مقيم بالخارج", "passport-renewal-abroad")]
    public void ChoosesVariant(string q, string expected) =>
        Assert.Equal(expected, Rules.ChooseProcedure("passport-renewal-tn", q));

    [Theory]
    [InlineData(0.30, false)]
    [InlineData(0.60, true)]
    public void RejectsLowScores(double score, bool expected) => Assert.Equal(expected, Rules.IsRelevant(score));
}
