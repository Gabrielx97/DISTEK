import { useState, useMemo } from "react";
import {
  Search,
  MessageCircle,
  Copy,
  Check,
  ExternalLink,
  Smartphone,
  Phone,
  Mail,
  Building,
  Tag,
  ChevronLeft,
  ChevronRight,
  Filter,
  Terminal,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import type { ProcessedContact } from "@/lib/types";

interface ContactPreviewTableProps {
  contacts: ProcessedContact[];
}

export function ContactPreviewTable({ contacts }: ContactPreviewTableProps) {
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState<"all" | "mobile" | "email" | "notes">("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredContacts = useMemo(() => {
    return contacts.filter((c) => {
      if (filterType === "mobile" && c.phoneType !== "mobile") return false;
      if (filterType === "email" && !c.email) return false;
      if (filterType === "notes" && !c.notes) return false;

      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.formattedPhone.includes(q) ||
        (c.email && c.email.toLowerCase().includes(q)) ||
        (c.company && c.company.toLowerCase().includes(q)) ||
        (c.groupOrTag && c.groupOrTag.toLowerCase().includes(q)) ||
        (c.notes && c.notes.toLowerCase().includes(q))
      );
    });
  }, [contacts, search, filterType]);

  const totalPages = Math.ceil(filteredContacts.length / pageSize) || 1;
  const paginatedContacts = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredContacts.slice(start, start + pageSize);
  }, [filteredContacts, page, pageSize]);

  const handleCopyPhone = (phone: string, id: string) => {
    const digits = phone.replace(/\D/g, "");
    navigator.clipboard.writeText(digits || phone);
    setCopiedId(id);
    toast.success(`Telefone ${phone} copiado para a área de transferência!`);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleOpenWhatsApp = (phone: string) => {
    const digits = phone.replace(/\D/g, "");
    if (!digits) {
      toast.error("Número de telefone não disponível para WhatsApp.");
      return;
    }
    const url = `https://wa.me/${digits}`;
    window.open(url, "_blank");
  };

  return (
    <div className="space-y-4">
      {/* Top Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-400" />
          <Input
            placeholder="Pesquisar registro por nome, telefone, e-mail, empresa..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="pl-10 text-xs font-mono bg-slate-950/80 border-emerald-500/20 focus:border-emerald-400 rounded-xl"
          />
        </div>

        <div className="flex items-center gap-2 font-mono">
          <Select
            value={filterType}
            onValueChange={(val: any) => {
              setFilterType(val);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[180px] text-xs font-mono bg-slate-950/80 border-emerald-500/20 rounded-xl">
              <Filter className="h-3.5 w-3.5 mr-1.5 text-emerald-400" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-slate-950 border-emerald-500/30 font-mono text-xs">
              <SelectItem value="all">
                Todos ({contacts.length})
              </SelectItem>
              <SelectItem value="mobile">
                WhatsApp / Celular
              </SelectItem>
              <SelectItem value="email">
                Com E-mail
              </SelectItem>
              <SelectItem value="notes">
                Com Notas
              </SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={String(pageSize)}
            onValueChange={(val) => {
              setPageSize(Number(val));
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[110px] text-xs font-mono bg-slate-950/80 border-emerald-500/20 rounded-xl">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-slate-950 border-emerald-500/30 font-mono text-xs">
              <SelectItem value="10">10 / pág</SelectItem>
              <SelectItem value="25">25 / pág</SelectItem>
              <SelectItem value="50">50 / pág</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Table Container */}
      <div className="rounded-2xl border border-emerald-500/20 bg-slate-950/80 overflow-hidden shadow-2xl backdrop-blur-2xl">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-slate-900/90 border-b border-emerald-500/20">
              <TableRow className="border-b border-emerald-500/20 hover:bg-transparent">
                <TableHead className="w-12 text-xs font-mono text-emerald-400">#</TableHead>
                <TableHead className="text-xs font-mono font-bold text-foreground">CONTATO</TableHead>
                <TableHead className="text-xs font-mono font-bold text-foreground">TELEFONE / WHATSAPP</TableHead>
                <TableHead className="text-xs font-mono font-bold text-foreground">E-MAIL</TableHead>
                <TableHead className="text-xs font-mono font-bold text-foreground">EMPRESA / CARGO</TableHead>
                <TableHead className="text-xs font-mono font-bold text-foreground">ETIQUETA</TableHead>
                <TableHead className="text-xs font-mono font-bold text-foreground text-right">AÇÕES</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedContacts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-32 text-center text-muted-foreground text-xs font-mono">
                    // Nenhum registro encontrado para a busca.
                  </TableCell>
                </TableRow>
              ) : (
                paginatedContacts.map((c, index) => {
                  const itemNumber = (page - 1) * pageSize + index + 1;
                  const initials = c.fullName
                    .split(" ")
                    .map((n) => n[0])
                    .slice(0, 2)
                    .join("")
                    .toUpperCase() || "C";

                  return (
                    <TableRow
                      key={c.id}
                      className="border-b border-border/30 hover:bg-slate-900/60 transition-colors"
                    >
                      {/* Index */}
                      <TableCell className="text-xs font-mono text-emerald-400/80">
                        {itemNumber < 10 ? `0${itemNumber}` : itemNumber}
                      </TableCell>

                      {/* Name & Avatar */}
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <div className="h-8 w-8 rounded-xl bg-gradient-to-tr from-emerald-500/20 to-cyan-500/20 text-emerald-300 font-bold text-xs flex items-center justify-center shrink-0 border border-emerald-500/40 shadow-sm">
                            {initials}
                          </div>
                          <div>
                            <div className="font-semibold text-xs text-foreground font-mono">
                              {c.fullName}
                            </div>
                            {c.notes && (
                              <div
                                className="text-[10px] text-muted-foreground line-clamp-1 max-w-[220px]"
                                title={c.notes}
                              >
                                {c.notes}
                              </div>
                            )}
                          </div>
                        </div>
                      </TableCell>

                      {/* Phone */}
                      <TableCell>
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 font-mono text-xs font-medium text-foreground">
                            <span className="text-emerald-300">{c.formattedPhone || "—"}</span>
                            {c.phoneType === "mobile" && (
                              <Badge
                                variant="secondary"
                                className="text-[9px] bg-emerald-950/80 text-emerald-400 border border-emerald-500/40 font-mono py-0 px-1.5"
                              >
                                WHATSAPP
                              </Badge>
                            )}
                            {c.phoneType === "landline" && (
                              <Badge
                                variant="outline"
                                className="text-[9px] text-muted-foreground font-mono py-0 px-1.5"
                              >
                                FIXO
                              </Badge>
                            )}
                          </div>
                          {c.secondaryPhone && (
                            <div className="text-[10px] font-mono text-muted-foreground">
                              2º: {c.secondaryPhone}
                            </div>
                          )}
                        </div>
                      </TableCell>

                      {/* Email */}
                      <TableCell>
                        {c.email ? (
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono">
                            <Mail className="h-3 w-3 text-indigo-400 shrink-0" />
                            <span className="truncate max-w-[180px]">{c.email}</span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground/30 text-xs font-mono">—</span>
                        )}
                      </TableCell>

                      {/* Company & Job */}
                      <TableCell>
                        {c.company || c.jobTitle ? (
                          <div className="text-xs font-mono">
                            {c.company && (
                              <div className="font-medium text-foreground flex items-center gap-1">
                                <Building className="h-3 w-3 text-amber-400 shrink-0" />
                                {c.company}
                              </div>
                            )}
                            {c.jobTitle && (
                              <div className="text-[10px] text-muted-foreground">
                                {c.jobTitle}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground/30 text-xs font-mono">—</span>
                        )}
                      </TableCell>

                      {/* Tag / Group */}
                      <TableCell>
                        {c.groupOrTag ? (
                          <Badge
                            variant="outline"
                            className="text-[10px] font-mono bg-pink-950/40 text-pink-400 border-pink-500/40 py-0.5"
                          >
                            <Tag className="h-2.5 w-2.5 mr-1" />
                            {c.groupOrTag}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground/30 text-xs font-mono">—</span>
                        )}
                      </TableCell>

                      {/* Actions */}
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {c.formattedPhone && (
                            <>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 rounded-lg bg-emerald-950/50 border border-emerald-500/30 text-emerald-400 hover:text-emerald-300 hover:bg-emerald-900/60 shadow-xs"
                                title="Abrir conversa direta no WhatsApp"
                                onClick={() => handleOpenWhatsApp(c.formattedPhone)}
                              >
                                <MessageCircle className="h-4 w-4" />
                              </Button>

                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 rounded-lg bg-slate-900/60 border border-border/50 text-muted-foreground hover:text-foreground"
                                title="Copiar telefone"
                                onClick={() => handleCopyPhone(c.formattedPhone, c.id)}
                              >
                                {copiedId === c.id ? (
                                  <Check className="h-4 w-4 text-emerald-400" />
                                ) : (
                                  <Copy className="h-4 w-4" />
                                )}
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination Bar */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-emerald-500/20 bg-slate-900/50 font-mono text-xs text-muted-foreground">
          <div>
            REGISTROS: <strong>{paginatedContacts.length}</strong> /{" "}
            <strong>{filteredContacts.length}</strong>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8 rounded-lg bg-slate-950 border-emerald-500/20"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="px-2 font-mono text-[11px]">
              PÁGINA {page} DE {totalPages}
            </span>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8 rounded-lg bg-slate-950 border-emerald-500/20"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
