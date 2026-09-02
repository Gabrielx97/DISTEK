import {
  Settings,
  Phone,
  UserCheck,
  Filter,
  Sparkles,
  Layers,
  CopyX,
  Sliders,
  ShieldAlert,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ContactFormattingOptions } from "@/lib/types";

interface ContactSettingsStepProps {
  options: ContactFormattingOptions;
  onOptionsChange: (newOptions: ContactFormattingOptions) => void;
}

export function ContactSettingsStep({
  options,
  onOptionsChange,
}: ContactSettingsStepProps) {
  const updateOption = <K extends keyof ContactFormattingOptions>(
    key: K,
    value: ContactFormattingOptions[K]
  ) => {
    onOptionsChange({
      ...options,
      [key]: value,
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-base font-bold text-foreground font-mono flex items-center gap-2">
          <Sliders className="h-4 w-4 text-emerald-400" />
          PARÂMETROS DE PADRONIZAÇÃO & LIMPEZA
        </h3>
        <p className="text-xs text-muted-foreground">
          Ajuste as diretrizes de sanitização de números e nomes antes da exportação final.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Section: Telefone & DDI */}
        <div className="p-5 rounded-3xl border border-emerald-500/30 bg-slate-950/80 backdrop-blur-xl space-y-4 shadow-sm">
          <div className="flex items-center gap-2 border-b border-emerald-500/20 pb-3">
            <div className="h-8 w-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
              <Phone className="h-4 w-4" />
            </div>
            <h4 className="text-sm font-semibold font-mono text-foreground">
              PROTOCOLOS DE TELEFONIA (DDI / WHATSAPP)
            </h4>
          </div>

          {/* DDI Selector */}
          <div className="space-y-1.5">
            <Label className="text-xs font-mono text-muted-foreground">
              CÓDIGO DE PAÍS PADRÃO (DDI)
            </Label>
            <div className="grid grid-cols-2 gap-2">
              <Select
                value={options.defaultDDI}
                onValueChange={(val) => updateOption("defaultDDI", val)}
              >
                <SelectTrigger className="text-xs font-mono bg-slate-900 border-border/60">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-slate-950 border-emerald-500/30 font-mono text-xs">
                  <SelectItem value="55">🇧🇷 Brasil (+55)</SelectItem>
                  <SelectItem value="1">🇺🇸 EUA / CAN (+1)</SelectItem>
                  <SelectItem value="351">🇵🇹 Portugal (+351)</SelectItem>
                  <SelectItem value="34">🇪🇸 Espanha (+34)</SelectItem>
                  <SelectItem value="54">🇦🇷 Argentina (+54)</SelectItem>
                </SelectContent>
              </Select>

              <Input
                placeholder="DDI (ex: 55)"
                value={options.defaultDDI}
                onChange={(e) =>
                  updateOption("defaultDDI", e.target.value.replace(/\D/g, ""))
                }
                className="text-xs font-mono bg-slate-900 border-border/60 text-emerald-300"
              />
            </div>
          </div>

          {/* DDD Default (optional) */}
          <div className="space-y-1.5">
            <Label className="text-xs font-mono text-muted-foreground">
              DDD PADRÃO (SE AUSENTE NO NÚMERO)
            </Label>
            <Input
              placeholder="Ex: 11, 21, 31 (Opcional)"
              value={options.defaultDDD}
              maxLength={3}
              onChange={(e) =>
                updateOption("defaultDDD", e.target.value.replace(/\D/g, ""))
              }
              className="text-xs font-mono bg-slate-900 border-border/60"
            />
          </div>

          {/* Switches for phone rules */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-900/60 border border-emerald-500/10">
              <div>
                <Label className="text-xs font-semibold font-mono cursor-pointer" htmlFor="sw-ddi">
                  ADICIONAR DDI (+55) AUTOMATICAMENTE
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Obrigatório para o WhatsApp sincronizar os números
                </p>
              </div>
              <Switch
                id="sw-ddi"
                checked={options.autoAddDDI}
                onCheckedChange={(checked) => updateOption("autoAddDDI", checked)}
              />
            </div>

            <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-900/60 border border-emerald-500/10">
              <div>
                <Label className="text-xs font-semibold font-mono cursor-pointer" htmlFor="sw-ninth">
                  CORRIGIR 9º DÍGITO (CELULARES BR)
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Converte números antigos de 8 para 9 dígitos
                </p>
              </div>
              <Switch
                id="sw-ninth"
                checked={options.autoAddNinthDigit}
                onCheckedChange={(checked) =>
                  updateOption("autoAddNinthDigit", checked)
                }
              />
            </div>
          </div>
        </div>

        {/* Section: Nomes & Limpeza */}
        <div className="p-5 rounded-3xl border border-cyan-500/30 bg-slate-950/80 backdrop-blur-xl space-y-4 shadow-sm">
          <div className="flex items-center gap-2 border-b border-cyan-500/20 pb-3">
            <div className="h-8 w-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 flex items-center justify-center">
              <UserCheck className="h-4 w-4" />
            </div>
            <h4 className="text-sm font-semibold font-mono text-foreground">
              NORMALIZAÇÃO DE NOMES & FILTROS
            </h4>
          </div>

          {/* Name Capitalize switch */}
          <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-900/60 border border-cyan-500/10">
            <div>
              <Label className="text-xs font-semibold font-mono cursor-pointer" htmlFor="sw-cap">
                CAPITALIZAR NOMES (TITLE CASE)
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Ex: "MARCOS SILVA" ➔ "Marcos Silva"
              </p>
            </div>
            <Switch
              id="sw-cap"
              checked={options.nameCapitalize}
              onCheckedChange={(checked) =>
                updateOption("nameCapitalize", checked)
              }
            />
          </div>

          {/* Prefixo e Sufixo */}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-mono text-muted-foreground">PREFIXO NO NOME</Label>
              <Input
                placeholder="Ex: Cliente - "
                value={options.namePrefix}
                onChange={(e) => updateOption("namePrefix", e.target.value)}
                className="text-xs font-mono bg-slate-900 border-border/60"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-mono text-muted-foreground">SUFIXO NO NOME</Label>
              <Input
                placeholder="Ex: [VIP]"
                value={options.nameSuffix}
                onChange={(e) => updateOption("nameSuffix", e.target.value)}
                className="text-xs font-mono bg-slate-900 border-border/60"
              />
            </div>
          </div>

          {/* Remover duplicados */}
          <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-900/60 border border-cyan-500/10">
            <div>
              <Label className="text-xs font-semibold font-mono cursor-pointer" htmlFor="sw-dup">
                REMOVER REGISTROS DUPLICADOS
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Descarta automaticamente telefones repetidos
              </p>
            </div>
            <Switch
              id="sw-dup"
              checked={options.removeDuplicates}
              onCheckedChange={(checked) =>
                updateOption("removeDuplicates", checked)
              }
            />
          </div>

          {/* Filtrar telefones invalidos */}
          <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-slate-900/60 border border-cyan-500/10">
            <div>
              <Label className="text-xs font-semibold font-mono cursor-pointer" htmlFor="sw-filter">
                FILTRAR APENAS NÚMEROS VÁLIDOS
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Ignora linhas sem número de telefone válido
              </p>
            </div>
            <Switch
              id="sw-filter"
              checked={options.filterInvalidPhones}
              onCheckedChange={(checked) =>
                updateOption("filterInvalidPhones", checked)
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}
