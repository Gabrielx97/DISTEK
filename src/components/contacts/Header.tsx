import { useState, useEffect } from "react";
import {
  FileSpreadsheet,
  HelpCircle,
  Sparkles,
  PhoneCall,
  CheckCircle2,
  Smartphone,
  Share2,
  Download,
  Moon,
  Sun,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";

interface HeaderProps {
  onReset?: () => void;
  hasData?: boolean;
}

export function Header({ onReset, hasData }: HeaderProps) {
  const [helpOpen, setHelpOpen] = useState(false);
  const [isDark, setIsDark] = useState(true);

  useEffect(() => {
    // Default to dark mode
    const root = document.documentElement;
    root.classList.add("dark");
  }, []);

  const toggleTheme = () => {
    const root = document.documentElement;
    if (root.classList.contains("dark")) {
      root.classList.remove("dark");
      setIsDark(false);
    } else {
      root.classList.add("dark");
      setIsDark(true);
    }
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        {/* Logo & Title */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 shadow-md shadow-emerald-500/20 text-white font-bold">
            <FileSpreadsheet className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-foreground sm:text-xl">
                Planilha para Contatos
              </h1>
              <Badge
                variant="secondary"
                className="bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 text-[11px] font-medium"
              >
                <Sparkles className="mr-1 h-3 w-3" /> Pro
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground hidden sm:block">
              Converta Excel/CSV para vCard (.vcf), WhatsApp e Google Contatos
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Theme Toggle Button */}
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            className="h-9 w-9 text-muted-foreground hover:text-foreground"
            title={isDark ? "Mudar para modo claro" : "Mudar para modo escuro"}
          >
            {isDark ? (
              <Sun className="h-4 w-4 text-amber-400 hover:rotate-45 transition-transform" />
            ) : (
              <Moon className="h-4 w-4 text-slate-700" />
            )}
          </Button>

          {hasData && (
            <Button
              variant="outline"
              size="sm"
              onClick={onReset}
              className="text-xs font-medium border-dashed border-destructive/40 text-destructive hover:bg-destructive/10"
            >
              Nova Planilha
            </Button>
          )}

          <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
            <DialogTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="text-xs gap-1.5 text-muted-foreground hover:text-foreground"
              >
                <HelpCircle className="h-4 w-4 text-emerald-600" />
                <span className="hidden sm:inline">Como Funciona</span>
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-xl">
                  <div className="h-8 w-8 rounded-lg bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center text-emerald-600">
                    <HelpCircle className="h-5 w-5" />
                  </div>
                  Guia Rápido: Como Importar seus Contatos
                </DialogTitle>
                <DialogDescription>
                  Siga o passo a passo para importar os contatos gerados no seu celular ou computador.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 pt-2">
                {/* Step 1 */}
                <div className="rounded-xl border border-border p-4 bg-muted/30">
                  <div className="flex items-start gap-3">
                    <div className="h-7 w-7 rounded-full bg-emerald-500 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                      1
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm flex items-center gap-2">
                        <Smartphone className="h-4 w-4 text-emerald-600" />
                        No WhatsApp / Android / iPhone (vCard .VCF)
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                        Ao clicar em <strong>Baixar vCard (.vcf)</strong>, envie o arquivo baixado para o seu WhatsApp ou abra direto no celular. Ao tocar no arquivo <code>.vcf</code>, seu telefone perguntará se deseja <strong>"Salvar todos os contatos"</strong> no aparelho ou na conta Google/iCloud. Em segundos todos os contatos aparecem no WhatsApp!
                      </p>
                    </div>
                  </div>
                </div>

                {/* Step 2 */}
                <div className="rounded-xl border border-border p-4 bg-muted/30">
                  <div className="flex items-start gap-3">
                    <div className="h-7 w-7 rounded-full bg-blue-500 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                      2
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-blue-600" />
                        No Google Contatos (Gmail / Android)
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                        Acesse <a href="https://contacts.google.com" target="_blank" rel="noreferrer" className="text-blue-600 underline font-medium">contacts.google.com</a>, clique no menu lateral em <strong>Importar</strong> e selecione o arquivo <strong>Google Contatos (CSV)</strong> ou o arquivo <strong>vCard (.vcf)</strong>. Eles serão sincronizados automaticamente com todos os seus celulares vinculados!
                      </p>
                    </div>
                  </div>
                </div>

                {/* Step 3 */}
                <div className="rounded-xl border border-border p-4 bg-muted/30">
                  <div className="flex items-start gap-3">
                    <div className="h-7 w-7 rounded-full bg-purple-500 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                      3
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm flex items-center gap-2">
                        <Share2 className="h-4 w-4 text-purple-600" />
                        Em Disparadores e Listas de Transmissão (TXT / CSV)
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                        Utilize a opção <strong>Lista de Números (WhatsApp)</strong> para copiar apenas os telefones formatados com DDI (Ex: <code>5511999998888</code>) prontos para colar em sistemas de automação, CRM ou campanhas.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Quick Tip */}
                <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-3 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                  <Sparkles className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    <strong>Dica Pro:</strong> Os números são formatados automaticamente com o código do país (+55) e o nono dígito (9), garantindo 100% de compatibilidade com o WhatsApp!
                  </span>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </header>
  );
}
