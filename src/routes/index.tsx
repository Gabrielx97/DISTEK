import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { TopNav } from "@/components/followup/TopNav";
import { SummaryHeader } from "@/components/followup/SummaryHeader";
import { BudgetExtractorCard } from "@/components/followup/BudgetExtractorCard";
import { DailyQueuePanel } from "@/components/followup/DailyQueuePanel";
import { AllFollowUpsDialog } from "@/components/followup/AllFollowUpsDialog";
import {
  INITIAL_DAILY_QUEUE,
  type FollowUpItem,
} from "@/lib/follow-up-types";

export const Route = createFileRoute("/")({
  component: FollowUpMainPage,
});

function FollowUpMainPage() {
  const [queueItems, setQueueItems] = useState<FollowUpItem[]>(INITIAL_DAILY_QUEUE);
  const [activeNavTab, setActiveNavTab] = useState<string>("Painel");
  const [isAllDialogOpen, setIsAllDialogOpen] = useState<boolean>(false);

  // Dynamic calculations for total count and sum of all budgets of the day
  const totalCount = queueItems.length;
  const totalAmount = useMemo(() => {
    return queueItems.reduce((acc, item) => acc + (item.budgetAmount || 0), 0);
  }, [queueItems]);

  // Handler for adding a new follow-up from the AI Extractor Card
  const handleSaveFollowUp = (newItemData: Omit<FollowUpItem, "id" | "createdAt">) => {
    const newItem: FollowUpItem = {
      ...newItemData,
      id: `fup-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    setQueueItems((prev) => [newItem, ...prev]);
  };

  // Handler to mark an item as completed
  const handleCompleteItem = (id: string) => {
    setQueueItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, status: "completed" } : item
      )
    );
  };

  return (
    <div className="min-h-screen bg-slate-50/75 text-slate-900 flex flex-col font-sans selection:bg-blue-500/20">
      {/* Top Navigation Bar */}
      <TopNav
        activeTab={activeNavTab}
        onTabChange={setActiveNavTab}
        pendingCount={totalCount}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Sub-header: Count + Compact Total Value Card */}
        <SummaryHeader
          totalCount={totalCount}
          totalAmount={totalAmount}
        />

        {/* Main Work Area: Split Card (2/3) + Daily Queue Panel (1/3) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Card: Left (Ctrl+V print) + Right (AI Extraction & Action) */}
          <div className="lg:col-span-8">
            <BudgetExtractorCard onSaveFollowUp={handleSaveFollowUp} />
          </div>

          {/* Right Panel: Daily Queue */}
          <div className="lg:col-span-4 h-full">
            <DailyQueuePanel
              items={queueItems}
              onViewAll={() => setIsAllDialogOpen(true)}
              onCompleteItem={handleCompleteItem}
            />
          </div>
        </div>
      </main>

      {/* Modal / Dialog: View All Follow-ups */}
      <AllFollowUpsDialog
        open={isAllDialogOpen}
        onOpenChange={setIsAllDialogOpen}
        items={queueItems}
        onCompleteItem={handleCompleteItem}
      />
    </div>
  );
}
