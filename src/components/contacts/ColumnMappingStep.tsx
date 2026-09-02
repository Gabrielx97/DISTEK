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
  Cpu,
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
    borderGlow: string;
  }> = [
    {
      key: "name",
      label: "Nome Completo",
      description: "Identificador do contato na agenda",
      icon: User,
      required: true,
      color: "text-blue-400 bg-blue-950/60 border-blue-500/40",
      borderGlow: "border-blue-500/30 hover:border-blue-400/60",
    },
    {
      key: "phone",
      label: "Telefone / WhatsApp Principal",
      description: "Número do WhatsApp com DDI (+55)",
      icon: Phone,
      required: true,
      color: "text-emerald-400 bg-emerald-950/60 border-emerald-500/40",
      borderGlow: "border-emerald-500/30 hover:border-emerald-400/60",
    },
    {
      key: "secondaryPhone",
      label: "Telefone Secundário / Fixo",
      description: "Linha comercial ou número secundário",
      icon: PhoneCall,
      required: false,
      color: "text-teal-400 bg-teal-950/60 border-teal-500/40",
      borderGlow: "border-teal-500/30 hover:border-teal-400/60",
    },
    {
      key: "email",
      label: "E-mail",
      description: "Endereço eletrônico do contato",
      icon: Mail,
      required: false,
      color: "text-indigo-400 bg-indigo-950/60 border-indigo-500/40",
      borderGlow: "border-indigo-500/30 hover:border-indigo-400/60",
    },
    {
      key: "company",
      label: "Empresa / Organização",
      description: "Razão social ou nome da firma",
      icon: Building2,
      required: false,
      color: "text-amber-400 bg-amber-950/60 border-amber-500/40",
      borderGlow: "border-amber-500/30 hover:border-amber-400/60",
    },
    {
      key: "jobTitle",
      label: "Cargo / Função",
      description: "Posição profissional na empresa",
      icon: Briefcase,
      required: false,
      color: "text-purple-400 bg-purple-950/60 border-purple-500/40",
      borderGlow: "border-purple-500/30 hover:border-purple-400/60",
    },
    {
      key: "groupOrTag",
      label: "Grupo / Etiqueta",
      description: "Marcador para segmentação (Ex: VIP, Clientes)",
      icon: Tag,
      required: false,
      color: "text-pink-400 bg-pink-950/60 border-pink-500/40",
      borderGlow: "border-pink-500/30 hover:border-pink-400/60",
    },
    {
      key: "notes",
      label: "Observações / Notas",
      description: "Histórico, detalhes ou anotações",
      icon: StickyNote,
      required: false,
      color: "text-orange-400 bg-orange-950/60 border-orange-500/40",
      borderGlow: "border-orange-500/30 hover:border-orange-400/60",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Sheet selector */}
      {sheetData.sheetNames.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl border border-emerald-500/30 bg-slate-950/80 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-mono font-bold text-foreground">
                ABAS DISPONÍVEIS NA PLANILHA
              </div>
              <div className="text-xs text-muted-foreground">
                Selecione a aba ativa para processamento
              </div>
            </div>
          </div>
          <Select
            value={sheetData.selectedSheet}
            onValueChange={(val) => onSheetChange && onSheetChange(val)}
          >
            <SelectTrigger className="w-[220px] font-mono text-xs bg-slate-900 border-emerald-500/30">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-slate-950 border-emerald-500/30 font-mono text-xs">
              {sheetData.sheetNames.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Auto-detection banner */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h3 className="text-base font-bold text-foreground font-mono flex items-center gap-2">
            MAPEAMENTO DE COLUNAS
            <Badge
              variant="outline"
              className="bg-emerald-950/60 text-emerald-400 border-emerald-500/40 text-[10px] font-mono tracking-wider uppercase py-0.5 px-2"
            >
              <Cpu className="mr-1 h-3 w-3 animate-pulse" /> AI AUTO-DETECT
            </Badge>
          </h3>
          <p className="text-xs text-muted-foreground">
            O algoritmo associou automaticamente as colunas da sua planilha aos atributos do contato.
          </p>
        </div>

        {(!isNameMapped || !isPhoneMapped) && (
          <Badge variant="destructive" className="flex items-center gap-1 text-xs font-mono">
            <AlertTriangle className="h-3.5 w-3.5" />
            CAMPOS OBRIGATÓRIOS: NOME E TELEFONE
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
              className={`p-4 rounded-2xl border transition-all duration-300 relative overflow-hidden backdrop-blur-xl ${
                selectedValue
                  ? "bg-slate-950/80 border-slate-700/80 hover:border-emerald-500/40 shadow-xs"
                  : field.required
                  ? "bg-amber-950/10 border-amber-500/30"
                  : "bg-slate-950/40 border-border/40"
              }`}
            >
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="flex items-center gap-3">
                  <div
                    className={`h-9 w-9 rounded-xl flex items-center justify-center border shrink-0 ${field.color}`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <Label className="text-sm font-semibold font-mono flex items-center gap-1.5 text-foreground">
                      {field.label}
                      {field.required && (
                        <span className="text-red-400 font-bold">*</span>
                      )}
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      {field.description}
                    </p>
                  </div>
                </div>

                {selectedValue && (
                  <div className="h-5 w-5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  </div>
                )}
              </div>

              {/* Select */}
              <div className="mt-3">
                <Select
                  value={selectedValue || "__NONE__"}
                  onValueChange={(val) => handleChange(field.key, val)}
                >
                  <SelectTrigger className="w-full text-xs font-mono bg-slate-900/90 border-border/60 hover:border-emerald-500/40">
                    <SelectValue placeholder="Selecione a coluna..." />
                  </SelectTrigger>
                  <SelectContent className="bg-slate-950 border-emerald-500/30 font-mono text-xs">
                    <SelectItem value="__NONE__" className="text-muted-foreground italic">
                      -- Não mapear este atributo --
                    </SelectItem>
                    {headers.map((h) => (
                      <SelectItem key={h} value={h} className="text-xs">
                        <span className="font-semibold text-emerald-300">{h}</span>
                        {previewMap[h]?.[0] && (
                          <span className="ml-2 text-[10px] text-muted-foreground">
                            (ex: {previewMap[h][0]})
                          </span>
                        )}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Sample preview chips */}
              {samples.length > 0 && (
                <div className="mt-3 flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] text-muted-foreground font-mono">
                    AMOSTRA:
                  </span>
                  {samples.map((s, idx) => (
                    <span
                      key={idx}
                      className="text-[11px] bg-slate-900 border border-emerald-500/20 text-emerald-300/90 px-2 py-0.5 rounded-md font-mono truncate max-w-[200px]"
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
