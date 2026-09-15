import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ImagePlus, Upload } from "lucide-react";
import { toast } from "sonner";

const PDFJS_MODULE_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs";
const PDFJS_WORKER_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";

function findSellerBudgetTarget(): HTMLElement | null {
  const sellerMode = Array.from(document.querySelectorAll("div")).some(
    (element) => element.textContent?.trim() === "Área do vendedor",
  );
  if (!sellerMode) return null;

  const heading = Array.from(document.querySelectorAll("h1")).find(
    (element) => element.textContent?.trim() === "Cadastrar orçamento.",
  );
  return heading?.parentElement ?? null;
}

function findNativeSellerImageInput(): HTMLInputElement | null {
  const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="file"]'));
  return inputs.find((input) => input.accept.split(",").some((value) => value.trim() === "image/*")) ?? null;
}

function sendImageToNativeSellerFlow(blob: Blob, fileName = "orcamento-colado.png") {
  const input = findNativeSellerImageInput();
  if (!input) {
    toast.error("Abra a tela Novo follow-up antes de importar o orçamento.");
    return false;
  }

  const type = blob.type.startsWith("image/") ? blob.type : "image/png";
  const extension = type.includes("jpeg") || type.includes("jpg") ? "jpg" : type.includes("webp") ? "webp" : "png";
  const normalizedName = fileName.includes(".") ? fileName : `${fileName}.${extension}`;
  const file = blob instanceof File && blob.type.startsWith("image/")
    ? blob
    : new File([blob], normalizedName, { type, lastModified: Date.now() });

  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

async function renderPdfFirstPage(file: File): Promise<Blob> {
  const pdfjs = (await import(/* @vite-ignore */ PDFJS_MODULE_URL)) as {
    GlobalWorkerOptions: { workerSrc: string };
    getDocument: (source: { data: Uint8Array }) => {
      promise: Promise<{
        getPage: (pageNumber: number) => Promise<{
          getViewport: (options: { scale: number }) => { width: number; height: number };
          render: (options: {
            canvasContext: CanvasRenderingContext2D;
            viewport: { width: number; height: number };
          }) => { promise: Promise<void> };
        }>;
      }>;
    };
  };

  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data: bytes }).promise;
  const page = await pdf.getPage(1);
  const viewport = page.getViewport({ scale: 2.5 });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Não foi possível preparar o PDF para leitura.");

  await page.render({ canvasContext: context, viewport }).promise;
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png", 0.96));
  if (!blob) throw new Error("Não foi possível converter o PDF em imagem.");
  return blob;
}

function clipboardImage(event: ClipboardEvent): File | null {
  const file = Array.from(event.clipboardData?.files ?? []).find((entry) => entry.type.startsWith("image/"));
  if (file) return file;

  const item = Array.from(event.clipboardData?.items ?? []).find(
    (entry) => entry.kind === "file" && entry.type.startsWith("image/"),
  );
  return item?.getAsFile() ?? null;
}

export function SellerBudgetImportEnhancer() {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [convertingPdf, setConvertingPdf] = useState(false);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const locate = () => setTarget(findSellerBudgetTarget());
    locate();
    const observer = new MutationObserver(locate);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  const processPdf = async (file: File) => {
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      toast.error("Selecione um arquivo PDF.");
      return;
    }
    if (convertingPdf) return;

    setConvertingPdf(true);
    try {
      const imageBlob = await renderPdfFirstPage(file);
      const sent = sendImageToNativeSellerFlow(imageBlob, `${file.name.replace(/\.pdf$/i, "")}-pagina-1.png`);
      if (sent) {
        toast.info("PDF convertido em imagem", {
          description: "Agora ele será lido pelo mesmo OCR usado no formulário.",
        });
      }
    } catch (error) {
      console.error("Erro ao converter PDF do orçamento:", error);
      toast.error("Não foi possível abrir ou converter esse PDF.");
    } finally {
      setConvertingPdf(false);
      if (pdfInputRef.current) pdfInputRef.current.value = "";
    }
  };

  const pasteFromClipboard = async () => {
    if (!navigator.clipboard?.read) {
      toast.info("Cole o orçamento com Ctrl+V", {
        description: "Clique nesta tela e pressione Ctrl+V com a imagem do orçamento copiada.",
      });
      return;
    }

    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find((type) => type.startsWith("image/"));
        if (!imageType) continue;
        const blob = await item.getType(imageType);
        sendImageToNativeSellerFlow(blob, "orcamento-colado.png");
        return;
      }
      toast.error("Nenhuma imagem encontrada na área de transferência.");
    } catch {
      toast.info("Pressione Ctrl+V para colar", {
        description: "O navegador não liberou a leitura automática da área de transferência.",
      });
    }
  };

  useEffect(() => {
    if (!target) return;

    const onPaste = (event: ClipboardEvent) => {
      const file = clipboardImage(event);
      if (!file) return;
      event.preventDefault();
      sendImageToNativeSellerFlow(file, file.name || "orcamento-colado.png");
    };

    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [target]);

  if (!target) return null;

  return createPortal(
    <div className="mt-4 rounded-2xl border border-blue-500/20 bg-blue-500/[.04] p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-black text-white">Importar orçamento</p>
          <p className="mt-1 text-xs text-slate-500">
            Imagem colada e PDF usam o mesmo leitor do formulário do vendedor.
          </p>
        </div>
        {convertingPdf && <span className="shrink-0 text-xs font-bold text-blue-300">Convertendo PDF…</span>}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          disabled={convertingPdf}
          onClick={() => void pasteFromClipboard()}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-black text-white disabled:opacity-50"
        >
          <ImagePlus className="h-4 w-4" />
          Colar orçamento
        </button>
        <button
          type="button"
          disabled={convertingPdf}
          onClick={() => pdfInputRef.current?.click()}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 text-sm font-black text-slate-200 disabled:opacity-50"
        >
          <Upload className="h-4 w-4" />
          Enviar PDF
        </button>
      </div>

      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void processPdf(file);
        }}
      />

      <p className="mt-3 text-[10px] text-slate-600">
        Também funciona colando direto com Ctrl+V. O PDF é convertido para imagem e passa pelo mesmo OCR.
      </p>
    </div>,
    target,
  );
}
