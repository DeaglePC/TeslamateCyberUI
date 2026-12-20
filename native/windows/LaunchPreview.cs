using System.IO;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;

namespace WattADrive;

// Persist only the fields rendered on the first frame. Server credentials remain in the web profile.
internal sealed class LaunchPreview : StackPanel
{
    internal record Message(string Action, bool Light, long At, string? Name, double? Battery,
                            string? Range, bool Metric, bool English)
    {
        internal bool Valid()
        {
            var now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            return Action == "save" && At <= now && At > now - 86_400_000 &&
                   Name is { Length: > 0 and <= 80 } && Range is { Length: <= 32 } &&
                   (Battery is null or (>= 0 and <= 100));
        }
    }

    private readonly string path;
    public bool Light { get; }

    internal LaunchPreview(string path)
    {
        this.path = path;
        VerticalAlignment = VerticalAlignment.Center;
        HorizontalAlignment = HorizontalAlignment.Center;
        var saved = ReadCache();
        Light = saved?.Light ?? false;
        Label("Watt a Drive", 21, FontWeights.SemiBold);
        if (saved == null) return;
        var time = DateTimeOffset.FromUnixTimeMilliseconds(saved.At).ToLocalTime();
        var battery = saved.Battery == null ? "—" : $"{saved.Battery:0}%";
        Label(saved.Name!, 17, FontWeights.Normal);
        Label($"{battery}    {saved.Range} {(saved.Metric ? "km" : "mi")}", 38, FontWeights.SemiBold);
        Label((saved.English ? "Last synced  " : "上次同步  ") + time.ToString("g"), 14, FontWeights.Normal, .7);
    }

    private void Label(string text, int size, FontWeight weight, double opacity = 1) =>
        Children.Add(new TextBlock
        {
            Text = text, FontSize = size, FontWeight = weight, Opacity = opacity,
            Foreground = Light ? Brushes.Black : Brushes.White,
            Margin = new Thickness(0, 6, 0, 6), TextAlignment = TextAlignment.Center,
            MaxWidth = 680, TextTrimming = TextTrimming.CharacterEllipsis
        });

    private Message? ReadCache()
    {
        try
        {
            var file = new FileInfo(path);
            if (!file.Exists) return null;
            if (file.Length <= 4096)
            {
                var saved = JsonSerializer.Deserialize<Message>(File.ReadAllText(path), JsonSerializerOptions.Web);
                if (saved?.Valid() == true) return saved;
            }
            file.Delete();
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException) { }
        return null;
    }

    internal void UpdateCache(Message message)
    {
        try
        {
            if (message.Action == "clear") File.Delete(path);
            else if (message.Valid())
                File.WriteAllText(path, JsonSerializer.Serialize(message, JsonSerializerOptions.Web));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
    }
}
