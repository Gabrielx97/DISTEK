export type FollowUpPriority = "high" | "medium" | "low";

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
  scheduledTime: string;
  notes?: string;
  quoteImage?: string;
  status: "pending" | "completed" | "rescheduled";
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

export const INITIAL_DAILY_QUEUE: FollowUpItem[] = [
  {
    id: "fup-1",
    clientName: "Mariana Vasconcelos",
    phone: "(11) 98452-1140",
    budgetAmount: 2450.0,
    budgetDate: "03/09/2026",
    reason: "Vai pensar",
    returnPeriod: "2 dias",
    priority: "high",
    scheduledTime: "09:30",
    status: "pending",
    createdAt: "2026-09-03T09:00:00Z",
  },
  {
    id: "fup-2",
    clientName: "Carlos Eduardo Souza",
    phone: "(21) 99120-8832",
    budgetAmount: 1950.0,
    budgetDate: "03/09/2026",
    reason: "Pediu desconto",
    returnPeriod: "Amanhã",
    priority: "high",
    scheduledTime: "10:15",
    status: "pending",
    createdAt: "2026-09-03T09:15:00Z",
  },
  {
    id: "fup-3",
    clientName: "Camila Ribeiro & Filhos",
    phone: "(31) 97412-5509",
    budgetAmount: 1850.0,
    budgetDate: "03/09/2026",
    reason: "Vai falar com a esposa",
    returnPeriod: "2 dias",
    priority: "medium",
    scheduledTime: "11:00",
    status: "pending",
    createdAt: "2026-09-03T09:30:00Z",
  },
  {
    id: "fup-4",
    clientName: "Roberto F. Guimarães",
    phone: "(41) 98845-7711",
    budgetAmount: 1600.0,
    budgetDate: "03/09/2026",
    reason: "Não atendeu",
    returnPeriod: "Amanhã",
    priority: "medium",
    scheduledTime: "11:45",
    status: "pending",
    createdAt: "2026-09-03T09:45:00Z",
  },
  {
    id: "fup-5",
    clientName: "Larissa Menezes",
    phone: "(19) 99234-9988",
    budgetAmount: 960.0,
    budgetDate: "02/09/2026",
    reason: "Sem dinheiro",
    returnPeriod: "1 semana",
    priority: "low",
    scheduledTime: "14:00",
    status: "pending",
    createdAt: "2026-09-03T10:00:00Z",
  },
  {
    id: "fup-6",
    clientName: "Lucas Mendonça - TechLog",
    phone: "(11) 97654-3210",
    budgetAmount: 2100.0,
    budgetDate: "03/09/2026",
    reason: "Vai pensar",
    returnPeriod: "3 dias",
    priority: "high",
    scheduledTime: "14:30",
    status: "pending",
    createdAt: "2026-09-03T10:15:00Z",
  },
  {
    id: "fup-7",
    clientName: "Fernanda Albuquerque",
    phone: "(85) 99871-2244",
    budgetAmount: 1400.0,
    budgetDate: "02/09/2026",
    reason: "Pediu desconto",
    returnPeriod: "2 dias",
    priority: "medium",
    scheduledTime: "15:15",
    status: "pending",
    createdAt: "2026-09-03T10:30:00Z",
  },
  {
    id: "fup-8",
    clientName: "Rodrigo Antunes",
    phone: "(48) 98401-9933",
    budgetAmount: 1500.0,
    budgetDate: "01/09/2026",
    reason: "Vai falar com a esposa",
    returnPeriod: "2 dias",
    priority: "low",
    scheduledTime: "16:00",
    status: "pending",
    createdAt: "2026-09-03T11:00:00Z",
  },
  {
    id: "fup-9",
    clientName: "Juliana Peixoto",
    phone: "(11) 98112-3344",
    budgetAmount: 850.0,
    budgetDate: "03/09/2026",
    priority: "low",
    scheduledTime: "16:30",
    status: "pending",
    createdAt: "2026-09-03T11:15:00Z",
    reason: "Vai pensar",
    returnPeriod: "2 dias",
  },
  {
    id: "fup-10",
    clientName: "Marcos Vinicius",
    phone: "(31) 99233-4455",
    budgetAmount: 1200.0,
    budgetDate: "03/09/2026",
    priority: "medium",
    scheduledTime: "16:45",
    status: "pending",
    createdAt: "2026-09-03T11:30:00Z",
    reason: "Pediu desconto",
    returnPeriod: "Amanhã",
  },
  {
    id: "fup-11",
    clientName: "Patrícia Lima",
    phone: "(21) 98777-6655",
    budgetAmount: 650.0,
    budgetDate: "03/09/2026",
    priority: "low",
    scheduledTime: "17:00",
    status: "pending",
    createdAt: "2026-09-03T11:45:00Z",
    reason: "Sem dinheiro",
    returnPeriod: "1 semana",
  },
  {
    id: "fup-12",
    clientName: "Bruno Castilho",
    phone: "(19) 99654-1122",
    budgetAmount: 1350.0,
    budgetDate: "02/09/2026",
    priority: "high",
    scheduledTime: "17:15",
    status: "pending",
    createdAt: "2026-09-03T12:00:00Z",
    reason: "Vai pensar",
    returnPeriod: "2 dias",
  },
  {
    id: "fup-13",
    clientName: "Aline Barreto",
    phone: "(71) 98822-3311",
    budgetAmount: 450.0,
    budgetDate: "03/09/2026",
    priority: "low",
    scheduledTime: "17:30",
    status: "pending",
    createdAt: "2026-09-03T12:15:00Z",
    reason: "Não atendeu",
    returnPeriod: "Amanhã",
  },
  {
    id: "fup-14",
    clientName: "Diego Silveira",
    phone: "(41) 99199-8877",
    budgetAmount: 1100.0,
    budgetDate: "03/09/2026",
    priority: "medium",
    scheduledTime: "17:45",
    status: "pending",
    createdAt: "2026-09-03T12:30:00Z",
    reason: "Pediu desconto",
    returnPeriod: "2 dias",
  },
  {
    id: "fup-15",
    clientName: "Vanessa Martins",
    phone: "(11) 98222-7788",
    budgetAmount: 780.0,
    budgetDate: "02/09/2026",
    priority: "low",
    scheduledTime: "18:00",
    status: "pending",
    createdAt: "2026-09-03T12:45:00Z",
    reason: "Vai falar com a esposa",
    returnPeriod: "3 dias",
  },
  {
    id: "fup-16",
    clientName: "Gabriel Ramos",
    phone: "(51) 99345-6677",
    budgetAmount: 450.0,
    budgetDate: "03/09/2026",
    priority: "medium",
    scheduledTime: "18:15",
    status: "pending",
    createdAt: "2026-09-03T13:00:00Z",
    reason: "Vai pensar",
    returnPeriod: "2 dias",
  },
  {
    id: "fup-17",
    clientName: "Beatriz Nogueira",
    phone: "(61) 98144-5522",
    budgetAmount: 350.0,
    budgetDate: "03/09/2026",
    priority: "low",
    scheduledTime: "18:30",
    status: "pending",
    createdAt: "2026-09-03T13:15:00Z",
    reason: "Não atendeu",
    returnPeriod: "Amanhã",
  },
  {
    id: "fup-18",
    clientName: "Cláudio Sampaio",
    phone: "(81) 99766-4433",
    budgetAmount: 470.0,
    budgetDate: "03/09/2026",
    priority: "medium",
    scheduledTime: "18:45",
    status: "pending",
    createdAt: "2026-09-03T13:30:00Z",
    reason: "Vai pensar",
    returnPeriod: "2 dias",
  },
];

export function formatCurrencyBRL(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function getRecommendedReturn(reason: FollowUpReason): ReturnPeriod {
  switch (reason) {
    case "Vai pensar":
      return "2 dias";
    case "Sem dinheiro":
      return "1 semana";
    case "Vai falar com a esposa":
      return "2 dias";
    case "Não atendeu":
      return "Amanhã";
    case "Pediu desconto":
      return "2 dias";
    default:
      return "2 dias";
  }
}
