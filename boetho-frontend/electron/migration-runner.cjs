const { spawn } = require('node:child_process')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')

const windows = process.platform === 'win32'
const cancelled = 'Migrations cancelled. Check the database before retrying.'
const unavailable = 'Could not start PHP. Check the PHP installation and project folder, then retry.'

// Keep the sole, non-inheritable job handle OUTSIDE the job so we can verify
// ActiveProcesses == 0, even if PHP leaves an orphan. The trusted launcher
// waits for a private stdin gate: no assignment, no PHP. If the supervisor
// dies, the gate closes and Windows kills the entire job. No PID lookups.
const windowsSupervisor = String.raw`
$ErrorActionPreference = 'Stop'
try {
    Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading.Tasks;

public static class MigrationJob {
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode)]
    static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll")]
    static extern bool SetInformationJobObject(IntPtr job, int kind, IntPtr data, int size);
    [DllImport("kernel32.dll")]
    static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll")]
    static extern bool TerminateJobObject(IntPtr job, uint code);
    [DllImport("kernel32.dll")]
    static extern bool QueryInformationJobObject(IntPtr job, int kind, IntPtr data, int size, IntPtr returned);
    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr handle);

    const string Launcher = @"
        $ErrorActionPreference = 'Stop'
        if ([Console]::ReadLine() -cne 'start') { exit 11 }
        try {
            $info = [Diagnostics.ProcessStartInfo]::new('php.exe', 'artisan migrate --no-interaction')
            $info.UseShellExecute = $false
            $info.CreateNoWindow = $true
            $php = [Diagnostics.Process]::Start($info)
        } catch { exit 11 }
        $php.WaitForExit()
        if ($php.ExitCode -eq 0) { exit 20 }
        exit 10
    ";

    public static int Run() {
        var job = CreateJobObject(IntPtr.Zero, null);
        if (job == IntPtr.Zero) return 12;
        // JOBOBJECT_EXTENDED_LIMIT_INFORMATION: LimitFlags follows two LARGE_INTEGERs.
        int size = IntPtr.Size == 8 ? 144 : 112;
        var data = Marshal.AllocHGlobal(size);
        try {
            Marshal.Copy(new byte[size], 0, data, size);
            Marshal.WriteInt32(data, 16, 0x2000); // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            if (!SetInformationJobObject(job, 9, data, size)) return 12;
            var cancel = Task.Run(() => Console.OpenStandardInput().ReadByte());
            var info = new ProcessStartInfo(Process.GetCurrentProcess().MainModule.FileName,
                "-NoLogo -NoProfile -NonInteractive -EncodedCommand " +
                Convert.ToBase64String(System.Text.Encoding.Unicode.GetBytes(Launcher)));
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            info.RedirectStandardInput = true;
            using (var launcher = Process.Start(info)) {
                if (!AssignProcessToJobObject(job, launcher.Handle)) {
                    launcher.StandardInput.Close();
                    return 12;
                }
                if (!cancel.IsCompleted) launcher.StandardInput.WriteLine("start");
                launcher.StandardInput.Close();
                while (!cancel.IsCompleted && !launcher.WaitForExit(25)) {}
                int result = launcher.HasExited ? launcher.ExitCode : 10;
                if (!TerminateJobObject(job, 1)) return 13;
                var timer = Stopwatch.StartNew();
                do {
                    // JOBOBJECT_BASIC_ACCOUNTING_INFORMATION.ActiveProcesses
                    if (!QueryInformationJobObject(job, 1, data, size, IntPtr.Zero)) return 13;
                    if (Marshal.ReadInt32(data, 40) == 0) {
                        return result == 20 ? 0 : result == 11 ? 11 : 10;
                    }
                    System.Threading.Thread.Sleep(20);
                } while (timer.ElapsedMilliseconds < 4000);
                return 13;
            }
        } finally {
            CloseHandle(job);
            Marshal.FreeHGlobal(data);
        }
    }
}
'@
} catch { exit 12 }
try { exit ([MigrationJob]::Run()) } catch { exit 13 }
`

function launch(cwd, env) {
  const options = { cwd, env, shell: false, detached: true, windowsHide: true, stdio: 'ignore' }
  if (!windows) return spawn('php', ['artisan', 'migrate', '--no-interaction'], options)
  const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe')
  const child = spawn(powershell, [
    '-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(windowsSupervisor, 'utf16le').toString('base64'),
  ], { ...options, stdio: ['pipe', 'ignore', 'ignore'] })
  child.stdin?.on('error', () => {}) // The supervisor may already be closing.
  return child
}

function signalGroup(pid, signal) {
  try {
    process.kill(-pid, signal)
    return true
  } catch (error) {
    if (error.code === 'ESRCH') return false
    // A group can be inaccessible while its last member is being reaped.
    // Treat that as still present; only ESRCH confirms cleanup.
    if (error.code === 'EPERM') return true
    throw error
  }
}

async function stopGroup(pid, interrupted, closed) {
  if (interrupted && signalGroup(pid, 'SIGTERM')) {
    await Promise.race([closed, delay(500, undefined, { ref: false })])
  }
  // The leader can exit before a descendant, even on a successful migration.
  if (!signalGroup(pid, 'SIGKILL')) return
  for (let attempt = 0; attempt < 100; attempt++) {
    if (!signalGroup(pid, 0)) return
    await delay(40)
  }
  throw new Error()
}

async function cleanup(child, interrupted, closed) {
  if (!windows) await stopGroup(child.pid, interrupted, closed)
  else if (interrupted) child.stdin.end('stop\n')
  if (!await Promise.race([closed, delay(6000, false, { ref: false })])) {
    if (windows) {
      child.kill('SIGKILL') // Uses the process handle; closing the job is the fail-safe.
      await Promise.race([closed, delay(4000, false, { ref: false })])
    }
    throw new Error()
  }
  if (windows && ![0, 10, 11, 12].includes(child.exitCode)) throw new Error()
}

async function runMigration({ cwd, env, signal, timeoutMs = 120_000 }) {
  if (signal?.aborted) throw new Error(cancelled)
  if (!cwd || !env) throw new Error(unavailable)
  let child
  try {
    child = launch(cwd, env)
  } catch {
    throw new Error(unavailable)
  }

  let failed = false
  child.on('error', () => { failed = true })
  const closed = new Promise(resolve => child.once('close', () => resolve(true)))
  let abort, timer
  const interrupted = new Promise(resolve => {
    abort = () => resolve('cancelled')
    signal?.addEventListener('abort', abort, { once: true })
    timer = setTimeout(() => resolve('timeout'), timeoutMs)
  })
  try {
    const reason = await Promise.race([closed.then(() => null), interrupted])
    if (!child.pid) throw new Error(unavailable)
    try {
      await cleanup(child, reason !== null, closed)
    } catch {
      throw Object.assign(new Error('Could not confirm migration cleanup. Check for running PHP processes and restart Boetheos before retrying.'), {
        code: 'MIGRATION_CLEANUP',
      })
    }
    if (signal?.aborted) throw new Error(cancelled)
    if (reason === 'timeout') throw new Error('Migrations timed out. Check the database and migration duration before retrying.')
    if (windows && child.exitCode === 11) throw new Error(unavailable)
    if (windows && child.exitCode === 12) throw new Error('Could not isolate PHP. Check Windows PowerShell and job permissions, then retry.')
    if (failed || child.exitCode !== 0 || child.signalCode) {
      throw new Error('Migrations failed. Review the migrations and database before retrying.')
    }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

module.exports = { runMigration }
