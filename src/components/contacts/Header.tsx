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
  Activity,
  Cpu,
  Terminal,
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
    <header className="sticky top-0 z-40 w-full border-b border-emerald-500/20 bg-background/80 backdrop-blur-xl supports-[backdrop-filter]:bg-background/60 transition-all">
      <div className="container mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        {/* Futuristic Logo & Title */}
        <div className="flex items-center gap-3.5">
          <div className="relative group">
            <div className="absolute -inset-1 bg-gradient-to-r from-emerald-500 via-cyan-500 to-teal-500 rounded-xl blur-sm opacity-70 group-hover:opacity-100 transition duration-500 animate-pulse-glow" />
            <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-slate-950 border border-emerald-500/40 text-emerald-400 font-bold shadow-inner">
              <Cpu className="h-5 w-5 animate-pulse text-emerald-400" />
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-extrabold tracking-wider text-foreground sm:text-lg uppercase font-mono flex items-center gap-1.5">
                <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 bg-clip-text text-transparent">
                  CONTACT.OS
                </span>
                <span className="text-muted-foreground text-xs font-normal">PRO</span>
              </h1>
              <Badge
                variant="outline"
                className="bg-emerald-500/10 text-emerald-400 border-emerald-500/30 text-[10px] font-mono tracking-widest uppercase hidden sm:flex items-center gap-1 px-2 py-0.5"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping inline-block" />
                V2.6 AI
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground font-mono hidden md:block tracking-wide">
              // ULTRA CONVERSOR DE PLANILHAS PARA VCARD & WHATSAPP
            </p>
          </div>
        </div>

        {/* Futuristic Actions */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Status Indicator */}
          <div className="hidden lg:flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900/60 border border-emerald-500/20 text-[11px] font-mono text-emerald-400">
            <Activity className="h-3 w-3 text-emerald-400 animate-pulse" />
            <span>SISTEMA PRONTO</span>
          </div>

          {/* Theme Toggle Button */}
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            className="h-9 w-9 rounded-xl border border-border/50 hover:border-emerald-500/40 text-muted-foreground hover:text-foreground bg-slate-950/40"
            title={isDark ? "Modo Claro" : "Modo Cyber Dark"}
          >
            {isDark ? (
              <Sun className="h-4 w-4 text-amber-400 transition-transform hover:rotate-90" />
            ) : (
              <Moon className="h-4 w-4 text-slate-300" />
            )}
          </Button>

          {hasData && (
            <Button
              variant="outline"
              size="sm"
              onClick={onReset}
              className="text-xs font-mono border-destructive/40 text-destructive bg-destructive/10 hover:bg-destructive/20 rounded-xl"
            >
              [ REINICIAR ]
            </Button>
          )}

          <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
            <DialogTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="text-xs font-mono gap-1.5 border-emerald-500/30 hover:border-emerald-500 text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 rounded-xl"
              >
                <Terminal className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">GUIA TERMINAL</span>
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto bg-slate-950/95 border-emerald-500/30 backdrop-blur-2xl text-foreground">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-lg font-mono text-emerald-400">
                  <Terminal className="h-5 w-5 text-emerald-400" />
                  [TERMINAL DE AJUDA // PROTOCOLO DE IMPORTAÇÃO]
                </DialogTitle>
                <DialogDescription className="font-mono text-xs text-muted-foreground">
                  Instruções para transferir contatos gerados para qualquer dispositivo móvel.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 pt-2 font-mono">
                {/* Step 1 */}
                <div className="rounded-xl border border-emerald-500/20 p-4 bg-slate-900/50 relative overflow-hidden">
                  <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/5 rounded-full blur-2xl pointer-events-none" />
                  <div className="flex items-start gap-3">
                    <div className="h-7 w-7 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                      01
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm flex items-center gap-2 text-foreground font-sans">
                        <Smartphone className="h-4 w-4 text-emerald-400" />
                        WhatsApp / iPhone (iOS) / Android (vCard .VCF)
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed font-sans">
                        Ao clicar em <strong>Baixar vCard (.vcf)</strong>, envie o arquivo para o seu WhatsApp ou abra diretamente no celular. Ao tocar no arquivo <code>.vcf</code>, o smartphone perguntará se deseja <strong>"Salvar todos os contatos"</strong> no aparelho. Em instantes eles já aparecem no WhatsApp!
                      </p>
                    </div>
                  </div>
                </div>

                {/* Step 2 */}
                <div className="rounded-xl border border-cyan-500/20 p-4 bg-slate-900/50 relative overflow-hidden">
                  <div className="flex items-start gap-3">
                    <div className="h-7 w-7 rounded-lg bg-cyan-500/20 border border-cyan-500/40 text-cyan-400 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                      02
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm flex items-center gap-2 text-foreground font-sans">
                        <CheckCircle2 className="h-4 w-4 text-cyan-400" />
                        Google Contatos (Gmail Cloud Sync)
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed font-sans">
                        Acesse <a href="https://contacts.google.com" target="_blank" rel="noreferrer" className="text-cyan-400 underline font-medium">contacts.google.com</a>, selecione <strong>Importar</strong> e faça upload do arquivo <strong>Google Contatos (CSV)</strong>. Todos os contatos sincronizam automaticamente na nuvem!
                      </p>
                    </div>
                  </div>
                </div>

                {/* Step 3 */}
                <div className="rounded-xl border border-purple-500/20 p-4 bg-slate-900/50 relative overflow-hidden">
                  <div className="flex items-start gap-3">
                    <div className="h-7 w-7 rounded-lg bg-purple-500/20 border border-purple-500/40 text-purple-400 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                      03
                    </div>
                    <div>
                      <h3 className="font-semibold text-sm flex items-center gap-2 text-foreground font-sans">
                        <Share2 className="h-4 w-4 text-purple-400" />
                        Disparadores & Campanhas (TXT WhatsApp Stream)
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed font-sans">
                        Copie a <strong>Lista de Números WhatsApp</strong> com 1 clique para colar diretamente em disparadores, CRMs ou ferramentas de transmissão em massa.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </header>
  );
}
