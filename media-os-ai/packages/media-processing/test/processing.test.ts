import { createHash } from "node:crypto";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ASPECT_RATIOS, ASPECT_SIZES, FRAME_MODES, checkFileSignature } from "@media-os/core";
import {
  FFMPEG_BIN,
  ProcessError,
  UnsupportedMediaError,
  assertProbeMatchesKind,
  burnSubtitlesArgs,
  clipArgs,
  compressArgs,
  convertArgs,
  defaultFrameTime,
  extractAudioArgs,
  posterArgs,
  probe,
  runFfmpeg,
  runProcess,
  sha256File,
  thumbnailArgs,
  variantArgs,
} from "../src";

let dir: string;
let landscape: string; // 640x360, 3 s, con audio
let portrait: string; // 360x640, 2 s, sin audio
let image: string;

async function lavfi(out: string, video: string, audio?: string, seconds = 3) {
  const args = ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", video];
  if (audio) args.push("-f", "lavfi", "-i", audio);
  args.push("-t", String(seconds), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast");
  if (audio) args.push("-c:a", "aac", "-shortest");
  args.push(out);
  await runProcess(FFMPEG_BIN, args);
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "media-proc-"));
  landscape = join(dir, "landscape.mp4");
  portrait = join(dir, "portrait.mp4");
  image = join(dir, "image.png");
  await lavfi(landscape, "testsrc2=size=640x360:rate=25", "sine=frequency=440:sample_rate=48000", 3);
  await lavfi(portrait, "testsrc2=size=360x640:rate=30", undefined, 2);
  await runProcess(FFMPEG_BIN, ["-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=800x600", "-frames:v", "1", image]);
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("probe", () => {
  it("lee duración, dimensiones y pistas", async () => {
    const info = await probe(landscape);
    expect(info.width).toBe(640);
    expect(info.height).toBe(360);
    expect(info.durationSeconds).toBeGreaterThan(2.9);
    expect(info.durationSeconds).toBeLessThan(3.2);
    expect(info.hasAudio).toBe(true);
    expect(info.videoCodec).toBe("h264");
    expect(info.fps).toBe(25);
    expect(() => assertProbeMatchesKind("video", info)).not.toThrow();
    expect(() => assertProbeMatchesKind("image", info)).toThrow(UnsupportedMediaError);

    const img = await probe(image);
    expect([img.width, img.height]).toEqual([800, 600]);
    expect(() => assertProbeMatchesKind("image", img)).not.toThrow();
  });

  it("rechaza listas de reproducción y archivos que no son multimedia", async () => {
    const playlist = join(dir, "fake.mp4");
    await writeFile(playlist, "#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1,\nfile:///etc/passwd\n#EXT-X-ENDLIST\n");
    // La capa de firma (core) ya lo rechaza...
    expect(checkFileSignature("video", "fake.mp4", await readFile(playlist)).ok).toBe(false);
    // ...y si llegara al worker, el contenedor no está permitido.
    const result = await probe(playlist).then(
      (info) => {
        try {
          assertProbeMatchesKind("video", info);
          return "accepted";
        } catch (e) {
          return e instanceof UnsupportedMediaError ? "rejected" : "other";
        }
      },
      (e) => (e instanceof ProcessError ? "rejected" : "other"),
    );
    expect(result).toBe("rejected");
  });

  it("video sin audio se rechaza como audio", async () => {
    expect(() => assertProbeMatchesKind("audio", { ...emptyProbe(), formatName: "mov,mp4,m4a,3gp,3g2,mj2", hasVideo: true })).toThrow();
  });
});

describe("versiones por formato sin deformar", () => {
  for (const aspect of ASPECT_RATIOS) {
    for (const mode of FRAME_MODES) {
      it(`${aspect} ${mode}`, async () => {
        const out = join(dir, `v-${aspect.replace(":", "x")}-${mode}.mp4`);
        const spec = variantArgs(portrait, out, aspect, mode, 30);
        const progress: number[] = [];
        await runFfmpeg(spec.args, { expectedSeconds: 2, onProgress: (p) => progress.push(p) });
        const info = await probe(out);
        expect(info.width).toBe(ASPECT_SIZES[aspect].width);
        expect(info.height).toBe(ASPECT_SIZES[aspect].height);
        expect(info.videoCodec).toBe("h264");
        expect(info.durationSeconds).toBeGreaterThan(1.9);
        expect(progress.every((p, i) => i === 0 || p > progress[i - 1]!)).toBe(true);
        const sar = await sampleAspect(out);
        expect(sar).toMatch(/^(1:1|N\/A)$/);
      }, 180_000);
    }
  }

  it("conserva el audio cuando existe", async () => {
    const out = join(dir, "v-audio.mp4");
    await runFfmpeg(variantArgs(landscape, out, "9:16", "fit", 30).args);
    const info = await probe(out);
    expect(info.hasAudio).toBe(true);
    expect(info.audioCodec).toBe("aac");
  });
});

describe("otras operaciones", () => {
  it("vista previa e imagen de miniatura", async () => {
    const poster = join(dir, "poster.jpg");
    await runFfmpeg(posterArgs(landscape, poster, defaultFrameTime(3), true).args);
    const p = await probe(poster);
    expect([p.width, p.height]).toEqual([640, 360]);
    expect(checkFileSignature("image", "poster.jpg", await readFile(poster)).ok).toBe(true);

    const imgPoster = join(dir, "img-poster.jpg");
    await runFfmpeg(posterArgs(image, imgPoster, null, false).args);
    expect((await probe(imgPoster)).width).toBe(640);

    const thumb = join(dir, "thumb.jpg");
    await runFfmpeg(thumbnailArgs(portrait, thumb, 1).args);
    const t = await probe(thumb);
    expect([t.width, t.height]).toEqual([1280, 720]);
    expect(checkFileSignature("thumbnail", "thumb.jpg", await readFile(thumb)).ok).toBe(true);
  });

  it("extrae audio en mp3 y m4a", async () => {
    for (const format of ["mp3", "m4a"] as const) {
      const out = join(dir, `audio.${format}`);
      const spec = extractAudioArgs(landscape, out, format);
      await runFfmpeg(spec.args);
      const info = await probe(out);
      expect(info.hasVideo).toBe(false);
      expect(info.hasAudio).toBe(true);
      expect(() => assertProbeMatchesKind("audio", info)).not.toThrow();
      expect(checkFileSignature("audio", `a.${format}`, await readFile(out)).ok).toBe(true);
    }
  });

  it("recorta un fragmento exacto", async () => {
    const out = join(dir, "clip.mp4");
    await runFfmpeg(clipArgs(landscape, out, 0.5, 2).args);
    const info = await probe(out);
    expect(info.durationSeconds).toBeGreaterThan(1.4);
    expect(info.durationSeconds).toBeLessThan(1.65);
    expect(info.hasAudio).toBe(true);
  });

  it("comprime sin ampliar nunca", async () => {
    const small = join(dir, "compress-small.mp4");
    await runFfmpeg(compressArgs(landscape, small, 30, 240).args);
    expect((await probe(small)).height).toBe(240);
    const same = join(dir, "compress-same.mp4");
    await runFfmpeg(compressArgs(landscape, same, 30, 1080).args);
    expect((await probe(same)).height).toBe(360);
  });

  it("convierte a webm y mov", async () => {
    const webm = join(dir, "conv.webm");
    const spec = convertArgs(portrait, webm, "webm");
    await runFfmpeg(spec.args);
    const info = await probe(webm);
    expect(info.videoCodec).toBe("vp9");
    expect(spec.mime).toBe("video/webm");
    expect(checkFileSignature("video", "conv.webm", await readFile(webm)).ok).toBe(true);

    const mov = join(dir, "conv.mov");
    await runFfmpeg(convertArgs(landscape, mov, "mov").args);
    expect(checkFileSignature("video", "conv.mov", await readFile(mov)).ok).toBe(true);
  });

  it("incrusta subtítulos (y rechaza nombres inseguros)", async () => {
    const work = await mkdtemp(join(dir, "subs-"));
    await writeFile(join(work, "subs.srt"), "1\n00:00:00,000 --> 00:00:02,500\nHola, ¿qué tal? Ñandú\n");
    const plain = join(work, "plain.mp4");
    const burned = join(work, "burned.mp4");
    await copyFile(landscape, join(work, "in.mp4"));
    await runFfmpeg(clipArgs(join(work, "in.mp4"), plain, 0, 2).args);
    await runFfmpeg(burnSubtitlesArgs(join(work, "in.mp4"), burned, "subs.srt").args, { cwd: work });
    expect((await probe(burned)).width).toBe(640);
    // Un fotograma con subtítulos debe diferir del original en la zona inferior.
    expect(await frameHash(burned, 1)).not.toBe(await frameHash(plain, 1));

    expect(() => burnSubtitlesArgs(plain, burned, "../x.srt")).toThrow();
    expect(() => burnSubtitlesArgs(plain, burned, "a.srt:force_style=x")).toThrow();
  });

  it("exige rutas absolutas", () => {
    expect(() => variantArgs("relativo.mp4", "/tmp/o.mp4", "1:1", "fit")).toThrow();
  });
});

describe("utilidades", () => {
  it("sha256 en streaming coincide con el hash en memoria", async () => {
    const expected = createHash("sha256").update(await readFile(landscape)).digest("hex");
    expect(await sha256File(landscape)).toBe(expected);
  });

  it("errores de proceso con código y salida", async () => {
    await expect(runFfmpeg(["-i", `file:${join(dir, "no-existe.mp4")}`, "-f", "null", "-"])).rejects.toBeInstanceOf(ProcessError);
    await expect(runProcess("binario-que-no-existe-xyz", [])).rejects.toThrow(/No se encontró/);
  });

  it("tiempo máximo", async () => {
    await expect(
      runFfmpeg(["-f", "lavfi", "-i", "testsrc2=size=1920x1080", "-t", "600", "-f", "null", "-"], { timeoutMs: 300 }),
    ).rejects.toThrow(/agotado/);
  });

  it("segundo por defecto de la vista previa", () => {
    expect(defaultFrameTime(null)).toBe(0);
    expect(defaultFrameTime(10)).toBe(1);
    expect(defaultFrameTime(600)).toBe(5);
  });
});

function emptyProbe() {
  return {
    formatName: "",
    durationSeconds: null,
    width: null,
    height: null,
    rotation: 0,
    fps: null,
    bitRate: null,
    videoCodec: null,
    audioCodec: null,
    hasVideo: false,
    hasAudio: false,
    audioChannels: null,
    sampleRate: null,
  };
}

async function sampleAspect(path: string): Promise<string> {
  const { stdout } = await runProcess("ffprobe", [
    "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=sample_aspect_ratio", "-of", "csv=p=0", path,
  ]);
  return stdout.trim();
}

async function frameHash(path: string, at: number): Promise<string> {
  const { stdout } = await runProcess(FFMPEG_BIN, [
    "-loglevel", "error", "-ss", String(at), "-i", path, "-frames:v", "1", "-vf", "crop=iw:ih/3:0:ih*2/3", "-f", "md5", "-",
  ]);
  return stdout.trim();
}
