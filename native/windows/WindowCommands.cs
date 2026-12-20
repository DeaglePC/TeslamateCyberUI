using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;

namespace WattADrive;

// Add actions to the title-bar menu (Alt+Space) without duplicating the dashboard's navigation bar.
internal static class WindowCommands
{
    private const int SystemCommand = 0x0112;
    private const int FirstCommand = 0x1000;
    private const int DarkMode = 20;

    private static readonly (string Command, string Zh, string En, string Key)[] Actions =
    [
        ("home", "车况", "Status", "Ctrl+1"),
        ("drive", "驾驶", "Drives", "Ctrl+2"),
        ("charge", "充电", "Charging", "Ctrl+3"),
        ("settings", "设置", "Settings", "Ctrl+4"),
        ("refresh", "刷新车况", "Refresh vehicle status", "Ctrl+R")
    ];

    internal static void Install(Window window, bool chinese, Action<string> run)
    {
        var hwnd = new WindowInteropHelper(window).Handle;
        var menu = GetSystemMenu(hwnd, false);
        if (menu == 0) return;
        AppendMenu(menu, 0x800, 0, null);
        for (var i = 0; i < Actions.Length; i++)
        {
            var item = Actions[i];
            AppendMenu(menu, 0, FirstCommand + (i << 4), (chinese ? item.Zh : item.En) + "\t" + item.Key);
        }
        var source = HwndSource.FromHwnd(hwnd);
        HwndSourceHook hook = (nint _, int message, nint wParam, nint _, ref bool handled) =>
        {
            if (message == SystemCommand)
            {
                var index = ((int)(wParam & 0xfff0) - FirstCommand) >> 4;
                if (index >= 0 && index < Actions.Length)
                {
                    handled = true;
                    run(Actions[index].Command);
                }
            }
            return 0;
        };
        source.AddHook(hook);
        // Keep the delegate alive for as long as the window. HwndSource may hold it weakly.
        window.Closed += (_, _) => { if (!source.IsDisposed) source.RemoveHook(hook); };
    }

    internal static void SetTitleBar(Window window, bool light)
    {
        int dark = light ? 0 : 1;
        DwmSetWindowAttribute(new WindowInteropHelper(window).Handle, DarkMode, ref dark, sizeof(int));
    }

    [DllImport("user32.dll")]
    private static extern nint GetSystemMenu(nint hwnd, bool revert);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern bool AppendMenu(nint menu, uint flags, nint id, string? label);
    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(nint hwnd, int attribute, ref int value, int size);
}
