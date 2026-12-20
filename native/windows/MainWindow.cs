using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Text.Json;
using System.Windows;
using System.Windows.Media;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Microsoft.Win32;

namespace WattADrive;

internal sealed class MainWindow : Window
{
    private const string Host = "watt-a-drive.example";
    private const string Origin = "https://" + Host;
    private const string Entry = Origin + "/index.html";
    private static readonly string WebRoot = Path.Combine(AppContext.BaseDirectory, "Web");
    private static readonly string DataRoot = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Watt a Drive");
    private static readonly bool Chinese = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "zh";
    private readonly WebView2 web = new() { AllowExternalDrop = false };
    private readonly LaunchPreview preview = new(Path.Combine(DataRoot, "launch.json"));

    [STAThread]
    public static int Main() => new Application().Run(new MainWindow());

    private MainWindow()
    {
        Title = "Watt a Drive";
        WindowStartupLocation = WindowStartupLocation.CenterScreen;
        Width = Math.Min(1250, SystemParameters.WorkArea.Width);
        Height = Math.Min(820, SystemParameters.WorkArea.Height);
        MinWidth = 790;
        MinHeight = 544;
        Content = preview;
        SourceInitialized += (_, _) =>
        {
            WindowCommands.Install(this, Chinese, RunCommand);
            SetAppearance(preview.Light);
        };
        Loaded += Start;
        Closed += (_, _) => web.Dispose();
    }

    private async void Start(object sender, RoutedEventArgs args)
    {
        Loaded -= Start;
        try
        {
            if (!File.Exists(Path.Combine(WebRoot, "index.html")))
                throw new FileNotFoundException(Chinese ? "请重新安装应用以恢复界面文件。" : "Reinstall the app to restore the dashboard files.");

            Directory.CreateDirectory(DataRoot);
            var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: Path.Combine(DataRoot, "WebView2"));
            if (!IsLoaded) return;
            // WebView2 can defer controller initialization while its HWND is hidden.
            Content = web;
            await web.EnsureCoreWebView2Async(environment);
            var core = web.CoreWebView2;
            core.SetVirtualHostNameToFolderMapping(Host, WebRoot, CoreWebView2HostResourceAccessKind.Deny);
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.NavigationStarting += (_, e) =>
            {
                if (IsDashboard(e.Uri)) return;
                e.Cancel = true;
                if (e.IsUserInitiated && !e.IsRedirected && IsDashboard(core.Source)) OpenLink(e.Uri);
            };
            core.NewWindowRequested += (_, e) =>
            {
                e.Handled = true;
                if (e.IsUserInitiated && IsDashboard(core.Source)) OpenLink(e.Uri);
            };
            core.LaunchingExternalUriScheme += (_, e) => e.Cancel = true;
            core.DownloadStarting += SaveImage;
            core.WebMessageReceived += ReceiveMessage;
            core.NavigationCompleted += (_, e) =>
            {
                if (e.IsSuccess && IsDashboard(core.Source)) web.Focus();
                else if (!e.IsSuccess && e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                {
                    var error = e.WebErrorStatus.ToString();
                    Dispatcher.InvokeAsync(() => Fail(error));
                }
            };

            // Only the packaged main document gets a bridge. No server address or key crosses it.
            await core.AddScriptToExecuteOnDocumentCreatedAsync($$"""
                if (window === top && location.origin === '{{Origin}}' && location.pathname === '/index.html') {
                    window.cyberNative = 'windows';
                    window.cyberPreview = { postMessage: data => chrome.webview.postMessage(data) };
                    window.cyberSystem = {
                        setLightAppearance: light => chrome.webview.postMessage({ action: 'theme', light })
                    };
                    addEventListener('keydown', event => {
                        if (event.altKey || event.shiftKey || event.metaKey || event.defaultPrevented) return;
                        const tab = event.ctrlKey && ['home','drive','charge','settings'][Number(event.key) - 1];
                        if (tab && window.cyberNavigate) {
                            event.preventDefault();
                            window.cyberNavigate(tab);
                        } else if ((event.key === 'F5' || (event.ctrlKey && event.key === 'r')) && window.cyberRefresh) {
                            event.preventDefault();
                            window.cyberRefresh();
                        }
                    });
                }
                """);
            core.Navigate(Entry);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            Console.Error.WriteLine("WebView2 Runtime not found");
            var prompt = Chinese ? "需要 Microsoft Edge WebView2 运行时。打开微软官方下载页？"
                                 : "Microsoft Edge WebView2 Runtime is required. Open the Microsoft download page?";
            if (MessageBox.Show(this, prompt, Title, MessageBoxButton.YesNo, MessageBoxImage.Information) == MessageBoxResult.Yes)
                OpenLink("https://developer.microsoft.com/microsoft-edge/webview2/#download");
            Close();
        }
        catch (Exception ex) { Fail(ex.Message); }
    }

    private void Fail(string message)
    {
        Console.Error.WriteLine(message);
        if (!IsLoaded) return;
        MessageBox.Show(this, (Chinese ? "无法加载应用。\n" : "Could not load the app.\n") + message,
            Title, MessageBoxButton.OK, MessageBoxImage.Error);
        Close();
    }

    private static bool IsDashboard(string url) =>
        url == Entry || url.StartsWith(Entry + "#", StringComparison.Ordinal);

    private void SetAppearance(bool light)
    {
        WindowCommands.SetTitleBar(this, light);
        var color = light ? Color.FromRgb(244, 246, 248) : Color.FromRgb(17, 18, 19);
        Background = new SolidColorBrush(color);
        web.DefaultBackgroundColor = System.Drawing.Color.FromArgb(color.R, color.G, color.B);
    }

    private void ReceiveMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!IsDashboard(e.Source)) return;
        var json = e.WebMessageAsJson;
        if (json.Length > 4096) return;
        try
        {
            var message = JsonSerializer.Deserialize<LaunchPreview.Message>(json, JsonSerializerOptions.Web);
            if (message?.Action == "theme") SetAppearance(message.Light);
            else if (message != null) preview.UpdateCache(message);
        }
        catch (JsonException) { /* Ignore malformed messages. */ }
    }

    private async void RunCommand(string command)
    {
        var core = web.CoreWebView2;
        if (core == null || !IsDashboard(core.Source)) return;
        var script = command == "refresh" ? "window.cyberRefresh?.()" : $"window.cyberNavigate?.('{command}')";
        try { await core.ExecuteScriptAsync(script); }
        catch (InvalidOperationException) when (!IsLoaded) { }
    }

    private static void OpenLink(string value)
    {
        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps ||
            uri.Host.Length == 0 || uri.UserInfo.Length != 0) return;
        var target = uri.AbsoluteUri;
        if (uri.Host == Host)
        {
            if (target != Origin + "/vehicle/CREDITS.txt") return;
            target = Path.Combine(WebRoot, "vehicle", "CREDITS.txt");
        }
        try { Process.Start(new ProcessStartInfo(target) { UseShellExecute = true }); }
        catch (Win32Exception) { /* No default handler for this link. */ }
    }

    private async void SaveImage(object? sender, CoreWebView2DownloadStartingEventArgs e)
    {
        var download = e.DownloadOperation;
        if (!download.Uri.StartsWith("blob:" + Origin + "/", StringComparison.Ordinal) ||
            download.MimeType != "image/png" || !IsDashboard(web.CoreWebView2.Source))
        {
            e.Cancel = true;
            return;
        }
        e.Handled = true;
        using var deferral = e.GetDeferral();
        // WebView2 callbacks cannot enter a second message loop. Show the dialog after returning.
        await Dispatcher.InvokeAsync(() =>
        {
            var picker = new SaveFileDialog
            {
                Filter = "PNG (*.png)|*.png",
                FileName = Path.GetFileNameWithoutExtension(e.ResultFilePath) + ".png",
                DefaultExt = ".png",
            };
            if (IsLoaded && picker.ShowDialog(this) == true &&
                string.Equals(Path.GetExtension(picker.FileName), ".png", StringComparison.OrdinalIgnoreCase))
                e.ResultFilePath = picker.FileName;
            else e.Cancel = true;
        });
    }
}
