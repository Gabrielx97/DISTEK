import {
  Settings,
  Phone,
  UserCheck,
  Filter,
  Sparkles,
  Layers,
  CopyX,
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
        <h3 className="text-base font-bold text-foreground flex items-center gap-2">
          <Settings className="h-4 w-4 text-emerald-600" />
          Regras de Formatação e Limpeza
        </h3>
        <p className="text-xs text-muted-foreground">
          Configure como os telefones e nomes devem ser tratados antes de gerar os contatos
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Section: Telefone & DDI */}
        <div className="p-4 rounded-xl border border-border bg-card space-y-4">
          <div className="flex items-center gap-2 border-b border-border/60 pb-2">
            <Phone className="h-4 w-4 text-emerald-600" />
            <h4 className="text-sm font-semibold text-foreground">
              Formatação Telefônica (WhatsApp / BR)
            </h4>
          </div>

          {/* DDI Selector */}
          <div className="space-y-1.5">
            <Label className="text-xs font-medium">País Padrão (DDI)</Label>
            <div className="grid grid-cols-2 gap-2">
              <Select
                value={options.defaultDDI}
                onValueChange={(val) => updateOption("defaultDDI", val)}
              >
                <SelectTrigger className="text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="55" className="text-xs">
                    🇧🇷 Brasil (+55)
                  </SelectItem>
                  <SelectItem value="1" className="text-xs">
                    🇺🇸 EUA / Canadá (+1)
                  </SelectItem>
                  <SelectItem value="351" className="text-xs">
                    🇵🇹 Portugal (+351)
                  </SelectItem>
                  <SelectItem value="34" className="text-xs">
                    🇪🇸 Espanha (+34)
                  </SelectItem>
                  <SelectItem value="54" className="text-xs">
                    🇦🇷 Argentina (+54)
                  </SelectItem>
                </SelectContent>
              </Select>

              <Input
                placeholder="DDI (ex: 55)"
                value={options.defaultDDI}
                onChange={(e) =>
                  updateOption("defaultDDI", e.target.value.replace(/\D/g, ""))
                }
                className="text-xs font-mono"
              />
            </div>
          </div>

          {/* DDD Default (optional) */}
          <div className="space-y-1.5">
            <Label className="text-xs font-medium">
              DDD Padrão (para números sem DDD)
            </Label>
            <Input
              placeholder="Ex: 11, 21, 31 (Opcional)"
              value={options.defaultDDD}
              maxLength={3}
              onChange={(e) =>
                updateOption("defaultDDD", e.target.value.replace(/\D/g, ""))
              }
              className="text-xs font-mono"
            />
          </div>

          {/* Switches for phone rules */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between gap-2">
              <div>
                <Label className="text-xs font-medium cursor-pointer" htmlFor="sw-ddi">
                  Adicionar DDI automaticamente (+55)
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Garante que o WhatsApp reconheça o número
                </p>
              </div>
              <Switch
                id="sw-ddi"
                checked={options.autoAddDDI}
                onCheckedChange={(checked) => updateOption("autoAddDDI", checked)}
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <div>
                <Label className="text-xs font-medium cursor-pointer" htmlFor="sw-ninth">
                  Corrigir 9º dígito em celulares BR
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
        <div className="p-4 rounded-xl border border-border bg-card space-y-4">
          <div className="flex items-center gap-2 border-b border-border/60 pb-2">
            <UserCheck className="h-4 w-4 text-blue-600" />
            <h4 className="text-sm font-semibold text-foreground">
              Padronização de Nomes e Filtros
            </h4>
          </div>

          {/* Name Capitalize switch */}
          <div className="flex items-center justify-between gap-2">
            <div>
              <Label className="text-xs font-medium cursor-pointer" htmlFor="sw-cap">
                Capitalizar Nomes (Title Case)
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Ex: "JOÃO DA SILVA" vira "João da Silva"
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
              <Label className="text-xs font-medium">Prefixo no Nome</Label>
              <Input
                placeholder="Ex: Cliente - "
                value={options.namePrefix}
                onChange={(e) => updateOption("namePrefix", e.target.value)}
                className="text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Sufixo no Nome</Label>
              <Input
                placeholder="Ex: [VIP]"
                value={options.nameSuffix}
                onChange={(e) => updateOption("nameSuffix", e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          {/* Remover duplicados */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <div>
              <Label className="text-xs font-medium cursor-pointer" htmlFor="sw-dup">
                Remover Contatos Duplicados
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Ignora números ou e-mails repetidos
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
          <div className="flex items-center justify-between gap-2">
            <div>
              <Label className="text-xs font-medium cursor-pointer" htmlFor="sw-filter">
                Filtrar apenas com telefone válido
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Descarta linhas sem número de telefone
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
