export type FollowUpPriority = "high" | "medium" | "low";
export type FollowUpStatus = "pending" | "completed" | "rescheduled" | "won" | "lost";

export type FollowUpReason =
  | "Vai pensar"
  | "Sem dinheiro"
  | "Vai falar com a esposa"
  | "Não atendeu"
  | "Pediu desconto";

export type ReturnPeriod = "Amanhã" | "2 dias" | "3 dias" | "1 semana";

export interface FollowUpItem {
  id: string;
  clientName: string;
  phone: string;
  budgetAmount: number;
  budgetDate: string;
  reason?: FollowUpReason;
  returnPeriod?: ReturnPeriod;
  priority: FollowUpPriority;
  scheduledDate?: string;
  scheduledTime: string;
  notes?: string;
  quoteImage?: string;
  status: FollowUpStatus;
  sellerName?: string;
  attempts?: number;
  convertedAmount?: number;
  lastContactAt?: string;
  completedAt?: string;
  createdAt: string;
}

export interface ExtractedBudgetData {
  clientName: string;
  phone: string;
  budgetAmount: number;
  budgetDate: string;
  itemsSummary?: string;
  rawConfidence?: number;
}

export interface SellerRankingRow {
  sellerName: string;
  totalFollowUps: number;
  completedFollowUps: number;
  conversions: number;
  recoveredRevenue: number;
  completionRate: number;
  conversionRate: number;
  overdue: number;
  score: number;
}

export const SELLERS = ["Kevin", "Quelly", "Karoline", "Thiago Silva"] as const;

export const INITIAL_DAILY_QUEUE: FollowUpItem[] = [
  {
    id: "fup-1",
    clientName: "Mariana Vasconcelos",
    phone: "(92) 98452-1140",
    budgetAmount: 2450,
    budgetDate: "12/09/2026",
    reason: "Vai pensar",
    returnPeriod: "2 dias",
    priority: "high",
    scheduledDate: "2026-09-14",
    scheduledTime: "09:30",
    status: "pending",
    sellerName: "Kevin",
    attempts: 1,
    createdAt: "2026-09-12T09:00:00-04:00",
  },
  {
    id: "fup-2",
    clientName: "Carlos Eduardo Souza",
    phone: "(92) 99120-8832",
    budgetAmount: 1950,
    budgetDate: "13/09/2026",
    reason: "Pediu desconto",
    returnPeriod: "Amanhã",
    priority: "high",
    scheduledDate: "2026-09-14",
    scheduledTime: "10:15",
    status: "pending",
    sellerName: "Quelly",
    attempts: 1,
    createdAt: "2026-09-13T09:15:00-04:00",
  },
  {
    id: "fup-3",
    clientName: "Camila Ribeiro & Filhos",
    phone: "(92) 97412-5509",
    budgetAmount: 1850,
    budgetDate: "12/09/2026",
    reason: "Vai falar com a esposa",
    returnPeriod: "2 dias",
    priority: "medium",
    scheduledDate: "2026-09-14",
    scheduledTime: "11:00",
    status: "pending",
    sellerName: "Karoline",
    attempts: 2,
    createdAt: "2026-09-12T09:30:00-04:00",
  },
  {
    id: "fup-4",
    clientName: "Roberto F. Guimarães",
    phone: "(92) 98845-7711",
    budgetAmount: 1600,
    budgetDate: "11/09/2026",
    reason: "Não atendeu",
    returnPeriod: "Amanhã",
    priority: "medium",
    scheduledDate: "2026-09-13",
    scheduledTime: "11:45",
    status: "pending",
    sellerName: "Kevin",
    attempts: 2,
    createdAt: "2026-09-11T09:45:00-04:00",
  },
  {
    id: "fup-5",
    clientName: "Larissa Menezes",
    phone: "(92) 99234-9988",
    budgetAmount: 960,
    budgetDate: "10/09/2026",
    reason: "Sem dinheiro",
    returnPeriod: "1 semana",
    priority: "low",
    scheduledDate: "2026-09-17",
    scheduledTime: "14:00",
    status: "rescheduled",
    sellerName: "Karoline",
    attempts: 1,
    createdAt: "2026-09-10T10:00:00-04:00",
  },
  {
    id: "fup-6",
    clientName: "Francisco",
    phone: "(92) 9532-5208",
    budgetAmount: 3870,
    budgetDate: "14/09/2026",
    reason: "Pediu desconto",
    returnPeriod: "2 dias",
    priority: "high",
    scheduledDate: "2026-09-16",
    scheduledTime: "14:30",
    status: "won",
    sellerName: "Kevin",
    attempts: 3,
    convertedAmount: 3870,
    completedAt: "2026-09-14T10:20:00-04:00",
    createdAt: "2026-09-14T08:10:00-04:00",
  },
  {
    id: "fup-7",
    clientName: "Fernanda Albuquerque",
    phone: "(92) 99871-2244",
    budgetAmount: 5400,
    budgetDate: "09/09/2026",
    reason: "Vai pensar",
    returnPeriod: "2 dias",
    priority: "high",
    scheduledDate: "2026-09-11",
    scheduledTime: "15:15",
    status: "won",
    sellerName: "Quelly",
    attempts: 2,
    convertedAmount: 5100,
    completedAt: "2026-09-12T15:30:00-04:00",
    createdAt: "2026-09-09T10:30:00-04:00",
  },
  {
    id: "fup-8",
    clientName: "Rodrigo Antunes",
    phone: "(92) 98401-9933",
    budgetAmount: 1500,
    budgetDate: "08/09/2026",
    reason: "Vai falar com a esposa",
    returnPeriod: "2 dias",
    priority: "low",
    scheduledDate: "2026-09-10",
    scheduledTime: "16:00",
    status: "completed",
    sellerName: "Thiago Silva",
    attempts: 1,
    completedAt: "2026-09-10T16:12:00-04:00",
    createdAt: "2026-09-08T11:00:00-04:00",
  },
];

export function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value || 0);
}

export function getRecommendedReturn(reason: FollowUpReason): ReturnPeriod {
  switch (reason) {
    case "Não atendeu":
      return "Amanhã";
    case "Sem dinheiro":
      return "1 semana";
    case "Vai pensar":
    case "Vai falar com a esposa":
    case "Pediu desconto":
    default:
      return "2 dias";
  }
}

export function priorityLabel(priority: FollowUpPriority): string {
  if (priority === "high") return "Quente";
  if (priority === "medium") return "Morno";
  return "Frio";
}

export function addReturnPeriod(base: Date, period: ReturnPeriod): Date {
  const result = new Date(base);
  const days = period === "Amanhã" ? 1 : period === "2 dias" ? 2 : period === "3 dias" ? 3 : 7;
  result.setDate(result.getDate() + days);
  return result;
}

export function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
