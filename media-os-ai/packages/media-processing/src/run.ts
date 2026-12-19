import { spawn } from "node:child_process";

/**
 * Ejecuta un binario (ffmpeg/ffprobe) SIN shell: los argumentos nunca se interpretan,
 * así que nombres de archivo o parámetros no pueden inyectar comandos.
 */
export interface RunOptions {
  cwd?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Recibe cada línea de stdout (útil para `-progress pipe:1`). */
  onStdoutLine?: (line: string) => void;
  /** Límite de stdout acumulado (ffprobe JSON). */
  maxStdoutBytes?: number;
}

export interface RunResult {
  stdout: string;
  stderr: string;
}

export class ProcessError extends Error {
  constructor(
    message: string,
    readonly exitCode: number | null,
    readonly stderrTail: string,
  ) {
    super(message);
    this.name = "ProcessError";
  }
}

export const FFMPEG_BIN = process.env.FFMPEG_PATH || "ffmpeg";
export const FFPROBE_BIN = process.env.FFPROBE_PATH || "ffprobe";

const STDERR_TAIL = 4000;

export function runProcess(bin: string, args: string[], options: RunOptions = {}): Promise<RunResult> {
  const { cwd, timeoutMs = 2 * 60 * 60 * 1000, signal, onStdoutLine, maxStdoutBytes = 8 * 1024 * 1024 } = options;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new ProcessError("Cancelado", null, ""));
    const child = spawn(bin, args, { cwd, shell: false, stdio: ["ignore", "pipe", "pipe"], signal });
    let stdout = "";
    let stdoutBytes = 0;
    let stderr = "";
    let pending = "";
    let settled = false;

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(new ProcessError(`Tiempo de proceso agotado (${Math.round(timeoutMs / 1000)} s)`, null, stderr));
    }, timeoutMs);

    function finish(error: Error | null) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve({ stdout, stderr });
    }

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdoutBytes += Buffer.byteLength(chunk);
      if (!onStdoutLine) {
        if (stdoutBytes > maxStdoutBytes) {
          child.kill("SIGKILL");
          finish(new ProcessError("Salida demasiado grande", null, ""));
          return;
        }
        stdout += chunk;
        return;
      }
      pending += chunk;
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) onStdoutLine(line.trim());
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(-STDERR_TAIL);
    });
    child.on("error", (err) => {
      const msg = (err as NodeJS.ErrnoException).code === "ENOENT" ? `No se encontró ${bin}` : err.message;
      finish(new ProcessError(msg, null, stderr));
    });
    child.on("close", (code) => {
      if (code === 0) finish(null);
      else finish(new ProcessError(`${bin} terminó con código ${code}`, code, stderr));
    });
  });
}

/** Ejecuta ffmpeg informando el progreso (0–100) si se conoce la duración esperada. */
export function runFfmpeg(
  args: string[],
  options: Omit<RunOptions, "onStdoutLine"> & { expectedSeconds?: number | null; onProgress?: (pct: number) => void } = {},
): Promise<RunResult> {
  const { expectedSeconds, onProgress, ...rest } = options;
  const full = ["-hide_banner", "-nostdin", "-y", "-loglevel", "error", "-progress", "pipe:1", "-nostats", ...args];
  let last = -1;
  return runProcess(FFMPEG_BIN, full, {
    ...rest,
    onStdoutLine: (line) => {
      if (!onProgress || !expectedSeconds || expectedSeconds <= 0) return;
      const m = /^out_time_us=(\d+)$/.exec(line);
      if (!m) return;
      const pct = Math.min(99, Math.floor((Number(m[1]) / 1e6 / expectedSeconds) * 100));
      if (pct > last) {
        last = pct;
        onProgress(pct);
      }
    },
  });
}
