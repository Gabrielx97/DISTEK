import { useMemo } from "react";
import {
  User,
  Phone,
  PhoneCall,
  Mail,
  Building2,
  Briefcase,
  Tag,
  StickyNote,
  Layers,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import type { RawSheetData, ColumnMapping } from "@/lib/types";

interface ColumnMappingStepProps {
  sheetData: RawSheetData;
  mapping: ColumnMapping;
  onMappingChange: (newMapping: ColumnMapping) => void;
  onSheetChange?: (sheetName: string) => void;
}

export function ColumnMappingStep({
  sheetData,
  mapping,
  onMappingChange,
  onSheetChange,
}: ColumnMappingStepProps) {
  const headers = sheetData.headers;

  // Compute 2 preview values for each header to show user
  const previewMap = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const h of headers) {
      const samples: string[] = [];
      for (const row of sheetData.rows) {
        const val = row[h];
        if (val !== undefined && val !== null && String(val).trim() !== "") {
          samples.push(String(val).trim());
          if (samples.length >= 2) break;
        }
      }
      map[h] = samples;
    }
    return map;
  }, [headers, sheetData.rows]);

  const handleChange = (field: keyof ColumnMapping, value: string) => {
    onMappingChange({
      ...mapping,
      [field]: value === "__NONE__" ? "" : value,
    });
  };

  const isNameMapped = Boolean(mapping.name);
  const isPhoneMapped = Boolean(mapping.phone);

  const fieldsConfig: Array<{
    key: keyof ColumnMapping;
    label: string;
    description: string;
    icon: any;
    required: boolean;
    color: string;
  }> = [
    {
      key: "name",
      label: "Nome Completo",
      description: "Nome que aparecerá no contato",
      icon: User,
      required: true,
      color: "text-blue-500 bg-blue-50 dark:bg-blue-950/40 border-blue-200",
    },
    {
      key: "phone",
      label: "Telefone / WhatsApp Principal",
      description: "Número de celular ou WhatsApp",
      icon: Phone,
      required: true,
      color: "text-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200",
    },
    {
      key: "secondaryPhone",
      label: "Telefone Secundário / Fixo",
      description: "Segundo número opcional",
      icon: PhoneCall,
      required: false,
      color: "text-teal-500 bg-teal-50 dark:bg-teal-950/40 border-teal-200",
    },
    {
      key: "email",
      label: "E-mail",
      description: "Endereço de e-mail do contato",
      icon: Mail,
      required: false,
      color: "text-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200",
    },
    {
      key: "company",
      label: "Empresa / Organização",
      description: "Nome da empresa",
      icon: Building2,
      required: false,
      color: "text-amber-500 bg-amber-50 dark:bg-amber-950/40 border-amber-200",
    },
    {
      key: "jobTitle",
      label: "Cargo / Função",
      description: "Profissão ou cargo ocupado",
      icon: Briefcase,
      required: false,
      color: "text-purple-500 bg-purple-50 dark:bg-purple-950/40 border-purple-200",
    },
    {
      key: "groupOrTag",
      label: "Grupo / Etiqueta",
      description: "Tag para organizar no celular (Ex: VIP, Clientes)",
      icon: Tag,
      required: false,
      color: "text-pink-500 bg-pink-50 dark:bg-pink-950/40 border-pink-200",
    },
    {
      key: "notes",
      label: "Observações / Notas",
      description: "Comentários e anotações extras",
      icon: StickyNote,
      required: false,
      color: "text-orange-500 bg-orange-50 dark:bg-orange-950/40 border-orange-200",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Sheet selector (if multiple sheets exist) */}
      {sheetData.sheetNames.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-border bg-muted/20">
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-emerald-600" />
            <div>
              <div className="text-sm font-semibold">Abas da Planilha</div>
              <div className="text-xs text-muted-foreground">
                Selecione a aba que deseja processar
              </div>
            </div>
          </div>
          <Select
            value={sheetData.selectedSheet}
            onValueChange={(val) => onSheetChange && onSheetChange(val)}
          >
            <SelectTrigger className="w-[220px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sheetData.sheetNames.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Auto-detection badge */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h3 className="text-base font-bold text-foreground flex items-center gap-2">
            Mapeamento de Colunas
            <Badge
              variant="outline"
              className="bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 text-xs font-normal"
            >
              <Sparkles className="mr-1 h-3 w-3" /> Auto-detectado
            </Badge>
          </h3>
          <p className="text-xs text-muted-foreground">
            Confirme quais colunas da sua planilha correspondem a cada dado do contato
          </p>
        </div>

        {(!isNameMapped || !isPhoneMapped) && (
          <Badge variant="destructive" className="flex items-center gap-1 text-xs">
            <AlertTriangle className="h-3.5 w-3.5" />
            Selecione ao menos Nome e Telefone
          </Badge>
        )}
      </div>

      {/* Mapping grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {fieldsConfig.map((field) => {
          const selectedValue = mapping[field.key] || "";
          const samples = selectedValue ? previewMap[selectedValue] || [] : [];
          const Icon = field.icon;

          return (
            <div
              key={field.key}
              className={`p-4 rounded-xl border transition-all ${
                selectedValue
                  ? "border-border bg-card shadow-xs"
                  : field.required
                  ? "border-amber-300 bg-amber-50/20 dark:border-amber-900"
                  : "border-border/60 bg-muted/10"
              }`}
            >
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <div
                    className={`h-8 w-8 rounded-lg flex items-center justify-center border ${field.color}`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <Label className="text-sm font-semibold flex items-center gap-1.5">
                      {field.label}
                      {field.required && (
                        <span className="text-red-500 font-bold">*</span>
                      )}
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      {field.description}
                    </p>
                  </div>
                </div>

                {selectedValue && (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-1" />
                )}
              </div>

              {/* Select */}
              <div className="mt-3">
                <Select
                  value={selectedValue || "__NONE__"}
                  onValueChange={(val) => handleChange(field.key, val)}
                >
                  <SelectTrigger className="w-full text-xs">
                    <SelectValue placeholder="Selecione a coluna..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__NONE__" className="text-muted-foreground text-xs italic">
                      -- Não mapear este campo --
                    </SelectItem>
                    {headers.map((h) => (
                      <SelectItem key={h} value={h} className="text-xs">
                        <span className="font-medium">{h}</span>
                        {previewMap[h]?.[0] && (
                          <span className="ml-2 text-[10px] text-muted-foreground opacity-75">
                            (ex: {previewMap[h][0]})
                          </span>
                        )}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Sample preview pills */}
              {samples.length > 0 && (
                <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] text-muted-foreground font-medium">
                    Exemplos:
                  </span>
                  {samples.map((s, idx) => (
                    <span
                      key={idx}
                      className="text-[11px] bg-muted px-2 py-0.5 rounded-md font-mono text-foreground/80 truncate max-w-[180px]"
                      title={s}
                    >
                      {s}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
