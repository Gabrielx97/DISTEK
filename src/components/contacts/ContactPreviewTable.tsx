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

  // Filtered contacts
  const filteredContacts = useMemo(() => {
    return contacts.filter((c) => {
      // Filter by category
      if (filterType === "mobile" && c.phoneType !== "mobile") return false;
      if (filterType === "email" && !c.email) return false;
      if (filterType === "notes" && !c.notes) return false;

      // Filter by text search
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
    toast.success(`Telefone ${phone} copiado!`);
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
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Pesquisar por nome, telefone, e-mail, empresa..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="pl-9 text-xs"
          />
        </div>

        <div className="flex items-center gap-2">
          <Select
            value={filterType}
            onValueChange={(val: any) => {
              setFilterType(val);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-[170px] text-xs">
              <Filter className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-xs">
                Todos ({contacts.length})
              </SelectItem>
              <SelectItem value="mobile" className="text-xs">
                Celular / WhatsApp
              </SelectItem>
              <SelectItem value="email" className="text-xs">
                Com E-mail
              </SelectItem>
              <SelectItem value="notes" className="text-xs">
                Com Observações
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
            <SelectTrigger className="w-[100px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="10" className="text-xs">
                10 / pág
              </SelectItem>
              <SelectItem value="25" className="text-xs">
                25 / pág
              </SelectItem>
              <SelectItem value="50" className="text-xs">
                50 / pág
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Table Container */}
      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead className="w-12 text-xs">#</TableHead>
                <TableHead className="text-xs font-semibold">Contato</TableHead>
                <TableHead className="text-xs font-semibold">Telefone / WhatsApp</TableHead>
                <TableHead className="text-xs font-semibold">E-mail</TableHead>
                <TableHead className="text-xs font-semibold">Empresa / Cargo</TableHead>
                <TableHead className="text-xs font-semibold">Etiqueta</TableHead>
                <TableHead className="text-xs font-semibold text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedContacts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-32 text-center text-muted-foreground text-xs">
                    Nenhum contato encontrado para o filtro aplicado.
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
                    <TableRow key={c.id} className="hover:bg-muted/30">
                      {/* # Index */}
                      <TableCell className="text-xs font-mono text-muted-foreground">
                        {itemNumber}
                      </TableCell>

                      {/* Name & Avatar */}
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-emerald-500/20 to-teal-500/30 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center justify-center shrink-0 border border-emerald-500/20">
                            {initials}
                          </div>
                          <div>
                            <div className="font-semibold text-xs text-foreground">
                              {c.fullName}
                            </div>
                            {c.notes && (
                              <div
                                className="text-[10px] text-muted-foreground line-clamp-1 max-w-[200px]"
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
                            <span>{c.formattedPhone || "—"}</span>
                            {c.phoneType === "mobile" && (
                              <Badge
                                variant="secondary"
                                className="text-[10px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-200 py-0 px-1"
                              >
                                Celular
                              </Badge>
                            )}
                            {c.phoneType === "landline" && (
                              <Badge
                                variant="outline"
                                className="text-[10px] text-muted-foreground py-0 px-1"
                              >
                                Fixo
                              </Badge>
                            )}
                          </div>
                          {c.secondaryPhone && (
                            <div className="text-[11px] font-mono text-muted-foreground">
                              2º: {c.secondaryPhone}
                            </div>
                          )}
                        </div>
                      </TableCell>

                      {/* Email */}
                      <TableCell>
                        {c.email ? (
                          <div className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                            <Mail className="h-3 w-3 text-indigo-500 shrink-0" />
                            <span className="truncate max-w-[180px]">{c.email}</span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground/40 text-xs">—</span>
                        )}
                      </TableCell>

                      {/* Company & Job */}
                      <TableCell>
                        {c.company || c.jobTitle ? (
                          <div className="text-xs">
                            {c.company && (
                              <div className="font-medium text-foreground flex items-center gap-1">
                                <Building className="h-3 w-3 text-amber-500 shrink-0" />
                                {c.company}
                              </div>
                            )}
                            {c.jobTitle && (
                              <div className="text-[11px] text-muted-foreground">
                                {c.jobTitle}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground/40 text-xs">—</span>
                        )}
                      </TableCell>

                      {/* Tag / Group */}
                      <TableCell>
                        {c.groupOrTag ? (
                          <Badge
                            variant="outline"
                            className="text-[10px] bg-pink-50 text-pink-700 dark:bg-pink-950 dark:text-pink-300 border-pink-200"
                          >
                            <Tag className="h-2.5 w-2.5 mr-1" />
                            {c.groupOrTag}
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground/40 text-xs">—</span>
                        )}
                      </TableCell>

                      {/* Actions */}
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          {c.formattedPhone && (
                            <>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
                                title="Abrir conversa no WhatsApp"
                                onClick={() => handleOpenWhatsApp(c.formattedPhone)}
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                              </Button>

                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-foreground"
                                title="Copiar telefone"
                                onClick={() => handleCopyPhone(c.formattedPhone, c.id)}
                              >
                                {copiedId === c.id ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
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
        <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-muted/10 text-xs text-muted-foreground">
          <div>
            Mostrando <strong>{paginatedContacts.length}</strong> de{" "}
            <strong>{filteredContacts.length}</strong> contatos
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="icon"
              className="h-7 w-7"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span className="px-2">
              Página {page} de {totalPages}
            </span>
            <Button
              variant="outline"
              size="icon"
              className="h-7 w-7"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
