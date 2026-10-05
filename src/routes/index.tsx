import { createFileRoute } from "@tanstack/react-router";
import {
  BrainCircuit,
  CheckCircle2,
  Download,
  Film,
  Play,
  Scissors,
  Sparkles,
  UploadCloud,
  WandSparkles,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

export const Route = createFileRoute("/")({
  component: VideoCutterPage,
});

type Aspect = "9:16" | "1:1" | "16:9";

const aspectSizes: Record<Aspect, { width: number; height: number; label: string }> = {
  "9:16": { width: 720, height: 1280, label: "Vertical" },
  "1:1": { width: 1080, height: 1080, label: "Quadrado" },
  "16:9": { width: 1280, height: 720, label: "Horizontal" },
};

function formatTime(value: number) {
  if (!Number.isFinite(value)) return "00:00";
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60);
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatBytes(bytes: number) {
  if (!bytes) return "0 MB";
  const mb = bytes / 1024 / 1024;
  return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
}

function VideoCutterPage() {
  const [file, setFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState("");
  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [aspect, setAspect] = useState<Aspect>("9:16");
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [downloadUrl, setDownloadUrl] = useState("");
  const [status, setStatus] = useState("Envie um vídeo para começar");
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number | null>(null);

  const clipDuration = Math.max(0, end - start);
  const aspectInfo = aspectSizes[aspect];

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  useEffect(() => {
    return () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    };
  }, [downloadUrl]);

  useEffect(() => {
    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, []);

  const loadFile = (selected: File) => {
    if (!selected.type.startsWith("video/")) {
      setStatus("Escolha um arquivo de vídeo válido.");
      return;
    }

    if (videoUrl) URL.revokeObjectURL(videoUrl);
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);

    const objectUrl = URL.createObjectURL(selected);
    setFile(selected);
    setVideoUrl(objectUrl);
    setDownloadUrl("");
    setDuration(0);
    setStart(0);
    setEnd(0);
    setProgress(0);
    setStatus("Carregando vídeo...");
  };

  const previewClip = async () => {
    const video = videoRef.current;
    if (!video || !file) return;
    video.pause();
    video.currentTime = start;
    await video.play();

    const watch = () => {
      if (video.currentTime >= end || video.ended) {
        video.pause();
        video.currentTime = start;
        return;
      }
      requestAnimationFrame(watch);
    };

    requestAnimationFrame(watch);
  };

  const drawCover = (
    ctx: CanvasRenderingContext2D,
    video: HTMLVideoElement,
    width: number,
    height: number,
  ) => {
    const sourceRatio = video.videoWidth / video.videoHeight;
    const targetRatio = width / height;
    let sx = 0;
    let sy = 0;
    let sw = video.videoWidth;
    let sh = video.videoHeight;

    if (sourceRatio > targetRatio) {
      sw = video.videoHeight * targetRatio;
      sx = (video.videoWidth - sw) / 2;
    } else {
      sh = video.videoWidth / targetRatio;
      sy = (video.videoHeight - sh) / 2;
    }

    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, width, height);
  };

  const exportClip = async () => {
    const video = videoRef.current as
      | (HTMLVideoElement & {
          captureStream?: () => MediaStream;
          mozCaptureStream?: () => MediaStream;
        })
      | null;
    const canvas = canvasRef.current;

    if (!video || !canvas || !file || clipDuration <= 0) return;

    if (typeof MediaRecorder === "undefined" || typeof canvas.captureStream !== "function") {
      setStatus("Seu navegador não oferece suporte ao exportador. Use Chrome ou Edge atualizado.");
      return;
    }

    setIsExporting(true);
    setProgress(0);
    setDownloadUrl("");
    setStatus("Preparando o corte...");

    const { width, height } = aspectInfo;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setIsExporting(false);
      setStatus("Não foi possível iniciar o render.");
      return;
    }

    video.pause();
    video.currentTime = start;

    await new Promise<void>((resolve) => {
      const ready = () => {
        video.removeEventListener("seeked", ready);
        resolve();
      };
      video.addEventListener("seeked", ready);
    });

    const outputStream = canvas.captureStream(30);
    const sourceStream =
      video.captureStream?.() ?? video.mozCaptureStream?.();

    sourceStream?.getAudioTracks().forEach((track) => outputStream.addTrack(track));

    const candidates = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ];
    const mimeType = candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";

    const recorder = new MediaRecorder(outputStream, mimeType ? { mimeType } : undefined);
    const chunks: BlobPart[] = [];

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };

    recorder.onstop = () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      outputStream.getTracks().forEach((track) => track.stop());
      const blob = new Blob(chunks, { type: mimeType || "video/webm" });
      const url = URL.createObjectURL(blob);
      setDownloadUrl(url);
      setIsExporting(false);
      setProgress(100);
      setStatus("Corte concluído. Arquivo pronto para baixar.");
      video.pause();
      video.currentTime = start;
    };

    const renderFrame = () => {
      drawCover(ctx, video, width, height);
      const current = video.currentTime;

      if (current >= end || video.ended) {
        video.pause();
        if (recorder.state !== "inactive") recorder.stop();
        return;
      }

      setProgress(Math.min(99, ((current - start) / clipDuration) * 100));
      animationRef.current = requestAnimationFrame(renderFrame);
    };

    recorder.start(250);
    setStatus("Renderizando o corte no navegador...");
    await video.play();
    animationRef.current = requestAnimationFrame(renderFrame);
  };

  const clipName = useMemo(() => {
    const original = file?.name.replace(/\.[^/.]+$/, "") || "video";
    return `${original}-corte-${formatTime(start).replace(":", "-")}-${formatTime(end).replace(":", "-")}.webm`;
  }, [file, start, end]);

  return (
    <main className="min-h-screen bg-[#09090b] text-zinc-100">
      <header className="border-b border-white/10 bg-black/40 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-xl bg-violet-500 text-white shadow-lg shadow-violet-500/20">
              <Scissors className="size-5" />
            </div>
            <div>
              <div className="text-lg font-extrabold tracking-tight">CorteAI</div>
              <div className="text-xs text-zinc-500">Vídeos longos em cortes prontos</div>
            </div>
          </div>
          <div className="hidden items-center gap-2 rounded-full border border-violet-400/20 bg-violet-500/10 px-3 py-1.5 text-xs font-semibold text-violet-300 sm:flex">
            <Sparkles className="size-3.5" />
            MVP de corte local
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-5 py-8 lg:px-8 lg:py-10">
        <div className="mb-8 max-w-3xl">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-zinc-300">
            <WandSparkles className="size-3.5 text-violet-400" />
            Motor de cortes
          </div>
          <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
            Corte seu vídeo sem sair do navegador.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-zinc-400 sm:text-base">
            Envie o vídeo, marque o trecho principal, escolha o formato e exporte. A próxima camada adicionará transcrição e seleção automática dos melhores momentos.
          </p>
        </div>

        <div className="grid gap-6 xl:grid-cols-[1.35fr_.65fr]">
          <div className="space-y-6">
            {!videoUrl ? (
              <label
                className="group flex min-h-[390px] cursor-pointer flex-col items-center justify-center rounded-3xl border border-dashed border-white/15 bg-white/[0.025] px-6 text-center transition hover:border-violet-400/50 hover:bg-violet-500/[0.04]"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  const dropped = event.dataTransfer.files?.[0];
                  if (dropped) loadFile(dropped);
                }}
              >
                <div className="grid size-16 place-items-center rounded-2xl bg-violet-500/10 text-violet-300 ring-1 ring-violet-400/20 transition group-hover:scale-105">
                  <UploadCloud className="size-8" />
                </div>
                <h2 className="mt-5 text-xl font-bold">Envie seu vídeo</h2>
                <p className="mt-2 max-w-md text-sm leading-6 text-zinc-500">
                  Arraste um arquivo para cá ou clique para selecionar. O vídeo fica no seu navegador durante esta etapa.
                </p>
                <span className="mt-5 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-zinc-950">
                  Selecionar vídeo
                </span>
                <input
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(event) => {
                    const selected = event.target.files?.[0];
                    if (selected) loadFile(selected);
                  }}
                />
              </label>
            ) : (
              <div className="overflow-hidden rounded-3xl border border-white/10 bg-black">
                <div className="relative aspect-video bg-zinc-950">
                  <video
                    ref={videoRef}
                    src={videoUrl}
                    controls
                    playsInline
                    className="h-full w-full object-contain"
                    onLoadedMetadata={(event) => {
                      const total = event.currentTarget.duration;
                      setDuration(total);
                      setStart(0);
                      setEnd(total);
                      setStatus("Vídeo pronto para cortar");
                    }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-zinc-950/80 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{file?.name}</p>
                    <p className="text-xs text-zinc-500">
                      {file ? formatBytes(file.size) : ""} · {formatTime(duration)}
                    </p>
                  </div>
                  <label className="cursor-pointer rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/10">
                    Trocar vídeo
                    <input
                      type="file"
                      accept="video/*"
                      className="hidden"
                      onChange={(event) => {
                        const selected = event.target.files?.[0];
                        if (selected) loadFile(selected);
                      }}
                    />
                  </label>
                </div>
              </div>
            )}

            <div className="rounded-3xl border border-white/10 bg-[#111113] p-5 sm:p-6">
              <div className="mb-5 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold">Trecho do corte</h2>
                  <p className="mt-1 text-xs text-zinc-500">Defina exatamente onde o corte começa e termina.</p>
                </div>
                <div className="rounded-lg bg-violet-500/10 px-3 py-1.5 text-xs font-bold text-violet-300">
                  {formatTime(clipDuration)}
                </div>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <label className="space-y-2">
                  <span className="text-xs font-semibold text-zinc-400">Início · {formatTime(start)}</span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, duration)}
                    step={0.1}
                    value={start}
                    disabled={!file}
                    onChange={(event) => {
                      const next = Number(event.target.value);
                      setStart(Math.min(next, Math.max(0, end - 0.2)));
                    }}
                    className="w-full accent-violet-500"
                  />
                </label>

                <label className="space-y-2">
                  <span className="text-xs font-semibold text-zinc-400">Fim · {formatTime(end)}</span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, duration)}
                    step={0.1}
                    value={end}
                    disabled={!file}
                    onChange={(event) => {
                      const next = Number(event.target.value);
                      setEnd(Math.max(next, Math.min(duration, start + 0.2)));
                    }}
                    className="w-full accent-violet-500"
                  />
                </label>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={previewClip}
                  disabled={!file || isExporting}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-bold transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Play className="size-4 fill-current" />
                  Prévia do trecho
                </button>
                {[15, 30, 60].map((seconds) => (
                  <button
                    key={seconds}
                    type="button"
                    disabled={!file}
                    onClick={() => setEnd(Math.min(duration, start + seconds))}
                    className="rounded-xl border border-white/10 px-3 py-2.5 text-xs font-semibold text-zinc-400 transition hover:bg-white/5 disabled:opacity-40"
                  >
                    +{seconds}s
                  </button>
                ))}
              </div>
            </div>
          </div>

          <aside className="space-y-6">
            <div className="rounded-3xl border border-white/10 bg-[#111113] p-5 sm:p-6">
              <h2 className="text-base font-bold">Formato final</h2>
              <p className="mt-1 text-xs text-zinc-500">O vídeo é reenquadrado automaticamente pelo centro.</p>

              <div className="mt-5 grid grid-cols-3 gap-2">
                {(Object.keys(aspectSizes) as Aspect[]).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setAspect(item)}
                    className={`rounded-xl border p-3 text-left transition ${
                      aspect === item
                        ? "border-violet-400/60 bg-violet-500/10 text-white"
                        : "border-white/10 bg-white/[0.025] text-zinc-400 hover:bg-white/5"
                    }`}
                  >
                    <div className="text-sm font-black">{item}</div>
                    <div className="mt-1 text-[10px]">{aspectSizes[item].label}</div>
                  </button>
                ))}
              </div>

              <div className="mt-5 rounded-2xl border border-white/10 bg-black/30 p-4">
                <div className="flex items-center gap-3">
                  <Film className="size-5 text-violet-400" />
                  <div>
                    <p className="text-sm font-semibold">{aspectInfo.width} × {aspectInfo.height}</p>
                    <p className="text-xs text-zinc-500">Saída WebM · áudio preservado</p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={exportClip}
                disabled={!file || clipDuration <= 0 || isExporting}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-violet-500 px-4 py-3.5 text-sm font-black text-white shadow-lg shadow-violet-500/20 transition hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Scissors className="size-4" />
                {isExporting ? "Gerando corte..." : "Gerar corte"}
              </button>

              {isExporting && (
                <div className="mt-4">
                  <div className="mb-2 flex justify-between text-[11px] font-semibold text-zinc-500">
                    <span>Renderizando</span>
                    <span>{Math.round(progress)}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/5">
                    <div
                      className="h-full rounded-full bg-violet-500 transition-all"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <p className="mt-2 text-[11px] leading-5 text-zinc-600">
                    Nesta versão o render acompanha a duração real do trecho.
                  </p>
                </div>
              )}

              {downloadUrl && (
                <a
                  href={downloadUrl}
                  download={clipName}
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-3 text-sm font-bold text-emerald-300 transition hover:bg-emerald-500/15"
                >
                  <Download className="size-4" />
                  Baixar corte
                </a>
              )}

              <div className="mt-4 flex items-start gap-2 text-xs leading-5 text-zinc-500">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                {status}
              </div>
            </div>

            <div className="rounded-3xl border border-violet-400/15 bg-gradient-to-b from-violet-500/[0.08] to-transparent p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <div className="grid size-10 place-items-center rounded-xl bg-violet-500/10 text-violet-300">
                  <BrainCircuit className="size-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold">Próxima camada: IA</h2>
                  <p className="text-xs text-zinc-500">Seleção automática de melhores momentos</p>
                </div>
              </div>
              <div className="mt-4 space-y-2 text-xs text-zinc-400">
                <p>• Transcrição com timestamps</p>
                <p>• Score de hook, retenção e emoção</p>
                <p>• 5–10 cortes sugeridos automaticamente</p>
                <p>• Legendas e enquadramento de rosto</p>
              </div>
            </div>
          </aside>
        </div>

        <canvas ref={canvasRef} className="hidden" />
      </section>
    </main>
  );
}
