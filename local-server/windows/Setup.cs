// The Windows installer and uninstaller for __NAME__, as one small program built two ways by
// local-server/package.mjs with the C# compiler that comes with Windows (.NET Framework 4):
//
//   INSTALL    __SETUP__-<version>.exe. It carries the whole program folder inside it
//              (payload.zip) and puts it in %LOCALAPPDATA%\Programs\__NAME__, for the person
//              running it alone: no administrator is asked for. It adds Start menu and desktop
//              shortcuts and an entry among the installed apps.
//   UNINSTALL  Uninstall.exe, left in that folder. It takes away the folder, the shortcuts
//              and that entry, and nothing else.
//
// Neither touches the GM's rooms and settings, which live apart in %LOCALAPPDATA%\__DATA__.
// Both take /quiet: no windows, the result in the exit code (0 done, 1 not) and in
// %TEMP%\__NAME__-setup.log. The installer also takes /update, which is how a copy puts in a
// newer version it has fetched (local-server/update.mjs, by way of __NAME__.cmd): quiet, and
// it waits a little for the copy that asked to finish stopping.
//
// Written for the compiler Windows has (C# 5): no newer syntax.

using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyProduct("__NAME__")]
[assembly: AssemblyDescription("__ABOUT__")]
[assembly: AssemblyVersion("__FILEVERSION__")]
[assembly: AssemblyFileVersion("__FILEVERSION__")]
[assembly: AssemblyInformationalVersion("__LABEL__")]
#if INSTALL
[assembly: AssemblyTitle("__NAME__ Setup")]
#else
[assembly: AssemblyTitle("Remove __NAME__")]
#endif

static class Program
{
    const string Name = "__NAME__";
    const string Version = "__VERSION__";
    const string About = "__ABOUT__";
    const string DataFolder = "__DATA__";
    const string UninstallKey = "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\" + Name;
    /** What must be in the folder for it to be ours: the installer checks them, the uninstaller won't remove a folder without them. */
    static readonly string[] Musts = new string[] { "node.exe", "local-server\\run.mjs", "dist\\tabletop\\index.js", Name + ".cmd", "installed.json", "Uninstall.exe" };

    static bool quiet;
#if INSTALL
    static bool update;
#endif

    static string Local { get { return Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData); } }
    static string InstallDir { get { return Path.Combine(Local, "Programs", Name); } }
    static string DataDir { get { return Path.Combine(Local, DataFolder); } }
    static string StartMenuLink { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), Name + ".lnk"); } }
    static string DesktopLink { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Name + ".lnk"); } }

    // ---------------------------------------------------------------- saying things

    static void Log(string text)
    {
        try { File.AppendAllText(Path.Combine(Path.GetTempPath(), Name + "-setup.log"), DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "  " + text + Environment.NewLine); }
        catch { }
    }

    static void Say(string text, bool bad)
    {
        Log(text.Replace("\n", " "));
        if (!quiet) MessageBox.Show(text, Name, MessageBoxButtons.OK, bad ? MessageBoxIcon.Error : MessageBoxIcon.Information);
    }

    static bool Ask(string text)
    {
        return MessageBox.Show(text, Name, MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes;
    }

    // ---------------------------------------------------------------- shared by both

    /** Whether a program in the folder is running (this one aside). A copy that's running can't be replaced or removed under it. */
    static bool Running(string dir)
    {
        string under = dir.TrimEnd('\\') + "\\";
        int me = Process.GetCurrentProcess().Id;
        foreach (Process p in Process.GetProcesses())
        {
            try
            {
                if (p.Id == me) continue;
                string exe = p.MainModule.FileName;
                if (exe.StartsWith(under, StringComparison.OrdinalIgnoreCase)) return true;
            }
            catch { }
            finally { p.Dispose(); }
        }
        return false;
    }

    /** Whether a folder is an installed copy: everything the installer puts in it is there. */
    static bool IsOurs(string dir)
    {
        foreach (string must in Musts) if (!File.Exists(Path.Combine(dir, must))) return false;
        return true;
    }

    /** Deletes a folder, trying again for a few seconds: a scanner or the system may hold a file a moment. */
    static void DeleteFolder(string dir)
    {
        for (int i = 0; ; i++)
        {
            try
            {
                if (Directory.Exists(dir)) Directory.Delete(dir, true);
                return;
            }
            catch (Exception)
            {
                if (i >= 24) throw;
                Thread.Sleep(500);
            }
        }
    }

    static int Fail(string what, Exception e)
    {
        Say(Name + " " + what + ".\n\n" + e.Message, true);
        return 1;
    }

    [STAThread]
    static int Main(string[] args)
    {
        foreach (string arg in args)
        {
            string a = arg.ToLowerInvariant();
            if (a == "/quiet" || a == "-quiet" || a == "/q" || a == "/s") quiet = true;
#if INSTALL
            if (a == "/update" || a == "-update") { quiet = true; update = true; }
#endif
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
#if INSTALL
        return Install();
#else
        return Uninstall();
#endif
    }

#if INSTALL
    // ---------------------------------------------------------------- installing

    static int Install()
    {
        try
        {
            if (!quiet && !Ask("Install " + Name + " " + Version + " on this computer, for you?\n\nIt goes in your own folder and needs no administrator.")) return 0;
            // An update is started by the copy that's stopping to make way for it: give that a moment.
            for (int i = 0; update && i < 60 && Running(InstallDir); i++) Thread.Sleep(500);
            if (Running(InstallDir)) throw new Exception(Name + " is running. Close its window, then run this installer again.");

            if (quiet) Unpack(null);
            else
            {
                Exception failed = null;
                using (Progress form = new Progress("Installing " + Name + "..."))
                {
                    BackgroundWorker worker = new BackgroundWorker();
                    worker.WorkerReportsProgress = true;
                    worker.DoWork += delegate { Unpack(worker); };
                    worker.ProgressChanged += delegate(object s, ProgressChangedEventArgs e) { form.Set(e.ProgressPercentage); };
                    worker.RunWorkerCompleted += delegate(object s, RunWorkerCompletedEventArgs e) { failed = e.Error; form.Finish(); };
                    form.Shown += delegate { worker.RunWorkerAsync(); };
                    Application.Run(form);
                }
                if (failed != null) throw failed;
            }

            Shortcut(StartMenuLink);
            Shortcut(DesktopLink);
            Register();
            Log((update ? "Updated to " : "Installed ") + Version + " in " + InstallDir);

            if (!quiet)
            {
                DialogResult start = MessageBox.Show(
                    Name + " is installed.\n\nIt's in the Start menu and on the desktop. The first time, it asks you to choose the GM's password; after that it opens in your browser.\n\nYour rooms and settings are kept in " + DataDir + ".\n\nStart it now?",
                    Name, MessageBoxButtons.YesNo, MessageBoxIcon.Information);
                if (start == DialogResult.Yes) Process.Start(new ProcessStartInfo(Path.Combine(InstallDir, Name + ".cmd")) { WorkingDirectory = InstallDir, UseShellExecute = true });
            }
            return 0;
        }
        catch (Exception e)
        {
            return Fail("wasn't installed", e);
        }
    }

    /** Moves a folder, trying again for a few seconds: a scanner or the system may hold a file in it a moment. */
    static void MoveFolder(string from, string to)
    {
        for (int i = 0; ; i++)
        {
            try
            {
                Directory.Move(from, to);
                return;
            }
            catch (Exception)
            {
                if (i >= 24) throw;
                Thread.Sleep(500);
            }
        }
    }

    /**
     * Unpacks the folder this program carries, beside where it goes, checks it's whole, then
     * swaps it in: a failure half way leaves an older copy working. The older copy is set
     * aside until the new one is in its place, and put back if that doesn't happen.
     */
    static void Unpack(BackgroundWorker worker)
    {
        string fresh = InstallDir + ".new";
        DeleteFolder(fresh);
        Directory.CreateDirectory(fresh);
        string root = Path.GetFullPath(fresh).TrimEnd('\\') + "\\";
        try
        {
            using (Stream packed = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
            {
                if (packed == null) throw new Exception("The installer is incomplete: it carries no files.");
                using (ZipArchive zip = new ZipArchive(packed, ZipArchiveMode.Read))
                {
                    int done = 0, total = zip.Entries.Count, shown = -1;
                    foreach (ZipArchiveEntry entry in zip.Entries)
                    {
                        done++;
                        string name = entry.FullName.Replace('/', '\\');
                        while (name.StartsWith(".\\")) name = name.Substring(2);
                        if (name.Length == 0 || name == ".") continue;
                        string to = Path.GetFullPath(Path.Combine(fresh, name));
                        // Nothing is ever written outside the folder, whatever a name says.
                        if (!to.StartsWith(root, StringComparison.OrdinalIgnoreCase)) throw new Exception("The installer is damaged: " + entry.FullName);
                        if (name.EndsWith("\\")) { Directory.CreateDirectory(to); continue; }
                        Directory.CreateDirectory(Path.GetDirectoryName(to));
                        using (Stream from = entry.Open())
                        using (FileStream file = new FileStream(to, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 16))
                            from.CopyTo(file, 1 << 16);
                        int percent = (int)(done * 100L / Math.Max(1, total));
                        if (worker != null && percent != shown) { shown = percent; worker.ReportProgress(percent); }
                    }
                }
            }
            foreach (string must in Musts)
                if (!File.Exists(Path.Combine(fresh, must))) throw new Exception("The installer is incomplete: " + must + " is missing.");
            string aside = InstallDir + ".old";
            DeleteFolder(aside);
            bool had = Directory.Exists(InstallDir);
            if (had) MoveFolder(InstallDir, aside);
            try
            {
                MoveFolder(fresh, InstallDir);
            }
            catch
            {
                if (had && !Directory.Exists(InstallDir)) try { Directory.Move(aside, InstallDir); } catch { }
                throw;
            }
            // The new one is in: the older copy can go. If something still holds a file of it, that isn't a failure.
            try { DeleteFolder(aside); } catch (Exception e) { Log("Couldn't clear " + aside + ": " + e.Message); }
        }
        catch
        {
            try { DeleteFolder(fresh); } catch { }
            throw;
        }
    }

    static void Shortcut(string path)
    {
        Type type = Type.GetTypeFromProgID("WScript.Shell");
        if (type == null) throw new Exception("Windows wouldn't make a shortcut (no WScript.Shell).");
        object shell = Activator.CreateInstance(type);
        object link = type.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { path });
        Type lt = link.GetType();
        lt.InvokeMember("TargetPath", BindingFlags.SetProperty, null, link, new object[] { Path.Combine(InstallDir, Name + ".cmd") });
        lt.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, link, new object[] { InstallDir });
        lt.InvokeMember("IconLocation", BindingFlags.SetProperty, null, link, new object[] { Path.Combine(InstallDir, "tabletop.ico") });
        lt.InvokeMember("Description", BindingFlags.SetProperty, null, link, new object[] { About });
        lt.InvokeMember("Save", BindingFlags.InvokeMethod, null, link, null);
    }

    /** Its entry among the installed apps (Settings, Apps): where it is, and how to remove it. */
    static void Register()
    {
        long bytes = 0;
        foreach (string f in Directory.GetFiles(InstallDir, "*", SearchOption.AllDirectories)) bytes += new FileInfo(f).Length;
        string uninstall = "\"" + Path.Combine(InstallDir, "Uninstall.exe") + "\"";
        using (RegistryKey key = Registry.CurrentUser.CreateSubKey(UninstallKey))
        {
            key.SetValue("DisplayName", Name);
            key.SetValue("DisplayVersion", Version);
            key.SetValue("DisplayIcon", Path.Combine(InstallDir, "tabletop.ico"));
            key.SetValue("InstallLocation", InstallDir);
            key.SetValue("UninstallString", uninstall);
            key.SetValue("QuietUninstallString", uninstall + " /quiet");
            key.SetValue("NoModify", 1, RegistryValueKind.DWord);
            key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            key.SetValue("EstimatedSize", (int)(bytes / 1024), RegistryValueKind.DWord);
        }
    }

    /** A small window with a bar, while the files are unpacked. */
    sealed class Progress : Form
    {
        readonly ProgressBar bar = new ProgressBar();
        bool finished;

        public Progress(string text)
        {
            Text = Name;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(380, 96);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            Label label = new Label();
            label.Text = text;
            label.AutoSize = true;
            label.Location = new Point(18, 18);
            bar.Location = new Point(18, 48);
            bar.Size = new Size(344, 22);
            Controls.Add(label);
            Controls.Add(bar);
        }

        public void Set(int percent) { bar.Value = Math.Max(0, Math.Min(100, percent)); }

        public void Finish() { finished = true; Close(); }

        // It can't be closed half way: the files are being written.
        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (!finished) e.Cancel = true;
            base.OnFormClosing(e);
        }
    }
#else
    // ---------------------------------------------------------------- removing

    /**
     * Uninstall.exe, run from the folder it's in: takes away the shortcuts, the entry among the
     * installed apps and everything in the folder but itself, then leaves the last step (itself
     * and the empty folder) to a command that outlives it, since a program can't delete its own file.
     */
    static int Uninstall()
    {
        string here = Path.GetFullPath(Path.GetDirectoryName(Application.ExecutablePath)).TrimEnd('\\');
        bool removed = false;
        try
        {
            // Only ever the folder the installer made. A copy of this program anywhere else removes nothing.
            if (!string.Equals(here, Path.GetFullPath(InstallDir).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase) || !IsOurs(here))
                throw new Exception("This isn't in an installed copy of " + Name + ", so nothing was removed.");
            if (!quiet && !Ask("Remove " + Name + " from this computer?\n\nYour rooms and settings stay where they are, in " + DataDir + ".")) return 0;
            if (Running(here)) throw new Exception(Name + " is running. Close its window, then try again.");

            foreach (string link in new string[] { StartMenuLink, DesktopLink }) if (File.Exists(link)) File.Delete(link);
            Registry.CurrentUser.DeleteSubKeyTree(UninstallKey, false);

            string self = Path.GetFullPath(Application.ExecutablePath);
            foreach (string dir in Directory.GetDirectories(here)) DeleteFolder(dir);
            foreach (string file in Directory.GetFiles(here))
                if (!string.Equals(Path.GetFullPath(file), self, StringComparison.OrdinalIgnoreCase)) File.Delete(file);
            removed = true;
            Log("Removed from " + here);

            Say(Name + " has been removed." + (Directory.Exists(DataDir) ? "\n\nYour rooms and settings are still in " + DataDir + ". Delete that folder too if you don't want them." : ""), false);
            return 0;
        }
        catch (Exception e)
        {
            return Fail("wasn't removed", e);
        }
        finally
        {
            // Once this program has gone: its own file, and the folder, now empty.
            if (removed)
            {
                try
                {
                    ProcessStartInfo last = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), "/c ping -n 3 127.0.0.1 >nul & rmdir /s /q \"" + here + "\"");
                    last.CreateNoWindow = true;
                    last.UseShellExecute = false;
                    last.WorkingDirectory = Path.GetTempPath();
                    Process.Start(last);
                }
                catch { }
            }
        }
    }
#endif
}
