import { EXTENSION_KEY, GECKO_ID, HOST_NAME } from '@pr-review/domain'
import { Effect, FileSystem, Stream } from 'effect'
import { ChildProcess, ChildProcessSpawner } from 'effect/process'
import { createHash } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** Chrome's id for an extension: the first 32 hex digits of sha256(public key), mapped 0-f to a-p. */
export const extensionIdFromKey = (key: string) =>
  [...createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32)].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('')

const baseManifest = (path: string) => ({ name: HOST_NAME, description: 'PR Review companion', path, type: 'stdio' })
export const hostManifest = (o: { path: string; extensionIds: ReadonlyArray<string> }) => ({ ...baseManifest(o.path), allowed_origins: o.extensionIds.map((id) => `chrome-extension://${id}/`) })
export const firefoxHostManifest = (path: string) => ({ ...baseManifest(path), allowed_extensions: [GECKO_ID] })

export type Wsl = { distro: string; localAppData: { linux: string; windows: string }; csc: string }
export type InstallPlan = {
  files: ReadonlyArray<{ path: string; content: string; executable?: boolean }>
  registry: ReadonlyArray<{ key: string; value: string }>
  compile?: { command: string; args: ReadonlyArray<string> }
}

const manifestFile = `${HOST_NAME}.json`
const firefoxManifestFile = `${HOST_NAME}.firefox.json`

/**
 * Browsers start the host with a bare PATH, so the launcher names node by absolute path.
 * Chromium browsers share one manifest, Firefox gets its own. Under WSL the browser runs on Windows: both point at an .exe
 * that enters the distro, registered in HKCU. An .exe because some managed machines block .bat files by policy; it is
 * compiled on install with the csc.exe every Windows ships in .NET Framework.
 */
export function installTargets(o: { platform: NodeJS.Platform; home: string; node: string; main: string; extensionIds: ReadonlyArray<string>; wsl?: Wsl }): InstallPlan {
  const launcher = join(o.home, '.local', 'share', 'pr-review', 'pr-review-host')
  const script = { path: launcher, content: `#!/bin/sh\nexec '${o.node}' '${o.main}' host\n`, executable: true }
  const manifest = (path: string) => JSON.stringify(hostManifest({ path, extensionIds: o.extensionIds }), null, 2)
  const firefox = (path: string) => JSON.stringify(firefoxHostManifest(path), null, 2)

  if (o.wsl) {
    const dir = { linux: `${o.wsl.localAppData.linux}/pr-review`, windows: `${o.wsl.localAppData.windows}\\pr-review` }
    const exe = `${dir.windows}\\pr-review-host.exe`
    // A JSON string is a valid C# string literal.
    const wslArgs = JSON.stringify(`-d ${o.wsl.distro} -e "${launcher}"`)
    return {
      files: [
        script,
        {
          path: `${dir.linux}/pr-review-host.cs`,
          content: `using System.Diagnostics;\nclass Host { static int Main() { var p = Process.Start(new ProcessStartInfo("wsl.exe", ${wslArgs}) { UseShellExecute = false }); p.WaitForExit(); return p.ExitCode; } }\n`,
        },
        { path: `${dir.linux}/${manifestFile}`, content: manifest(exe) },
        { path: `${dir.linux}/${firefoxManifestFile}`, content: firefox(exe) },
      ],
      compile: { command: o.wsl.csc, args: ['/nologo', `/out:${exe}`, `${dir.windows}\\pr-review-host.cs`] },
      registry: [
        { key: `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${HOST_NAME}`, value: `${dir.windows}\\${manifestFile}` },
        { key: `HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\${HOST_NAME}`, value: `${dir.windows}\\${manifestFile}` },
        { key: `HKCU\\Software\\Mozilla\\NativeMessagingHosts\\${HOST_NAME}`, value: `${dir.windows}\\${firefoxManifestFile}` },
      ],
    }
  }
  const mac = o.platform === 'darwin'
  const chromeDirs = mac
    ? [join(o.home, 'Library', 'Application Support', 'Google', 'Chrome', 'NativeMessagingHosts'), join(o.home, 'Library', 'Application Support', 'Microsoft Edge', 'NativeMessagingHosts')]
    : [
        join(o.home, '.config', 'google-chrome', 'NativeMessagingHosts'),
        join(o.home, '.config', 'chromium', 'NativeMessagingHosts'),
        join(o.home, '.config', 'microsoft-edge', 'NativeMessagingHosts'),
      ]
  const firefoxDir = mac ? join(o.home, 'Library', 'Application Support', 'Mozilla', 'NativeMessagingHosts') : join(o.home, '.mozilla', 'native-messaging-hosts')
  return {
    files: [
      script,
      ...chromeDirs.map((d) => ({ path: join(d, manifestFile), content: manifest(launcher) })),
      { path: join(firefoxDir, manifestFile), content: firefox(launcher) },
    ],
    registry: [],
  }
}

const output = (command: string, args: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
    return (yield* spawner.string(ChildProcess.make(command, args))).trim()
  })

const detectWsl = Effect.gen(function* () {
  const distro = process.env.WSL_DISTRO_NAME
  if (!distro) return undefined
  const windows = (yield* output('cmd.exe', ['/c', 'echo %LOCALAPPDATA%'])).replace(/\r/g, '')
  const windir = (yield* output('cmd.exe', ['/c', 'echo %WINDIR%'])).replace(/\r/g, '')
  return {
    distro,
    localAppData: { windows, linux: yield* output('wslpath', ['-u', windows]) },
    csc: `${yield* output('wslpath', ['-u', windir])}/Microsoft.NET/Framework64/v4.0.30319/csc.exe`,
  } satisfies Wsl
})

export const install = Effect.fn('install')(function* (extensionIds: ReadonlyArray<string>) {
  const fs = yield* FileSystem.FileSystem
  const wsl = yield* detectWsl
  const plan = installTargets({
    platform: process.platform,
    home: homedir(),
    node: process.execPath,
    // The file this runs from: src/main.ts in a checkout, dist/main.mjs from a release.
    main: realpathSync(process.argv[1]!),
    extensionIds,
    ...(wsl ? { wsl } : {}),
  })
  for (const f of plan.files) {
    yield* fs.makeDirectory(dirname(f.path), { recursive: true })
    yield* fs.writeFileString(f.path, f.content)
    if (f.executable) yield* fs.chmod(f.path, 0o755)
  }
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  if (plan.compile && (yield* spawner.exitCode(ChildProcess.make(plan.compile.command, plan.compile.args))) !== 0)
    return yield* Effect.fail(new Error(`Could not compile the launcher with ${plan.compile.command}. If a PR Review tab is open, close it and run install again.`))
  for (const r of plan.registry) yield* spawner.exitCode(ChildProcess.make('reg.exe', ['add', r.key, '/ve', '/t', 'REG_SZ', '/d', r.value, '/f']))
  return plan
})

export const defaultExtensionId = extensionIdFromKey(EXTENSION_KEY)
