"use client";

import { useState } from "react";
import { Sheet, SheetContent, SheetTitle } from "./ui/sheet";
import { SupportChatPanel } from "./SupportChatPanel";
import { cn } from "./ui/utils";
import { useCerigaTranslation } from "../i18n/i18n";

/**
 * Support chat sheet. The launcher lives in the sidebar (see SidebarLayout), so nothing floats over page content.
 */
export function DashboardLiveChat({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useCerigaTranslation();
  const setOpen = onOpenChange;
  const [desktopExpanded, setDesktopExpanded] = useState(false);

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          forceMount
          side="right"
          className={cn(
            "flex flex-col gap-0 overflow-hidden bg-white p-0 text-[#1f1f1d] [&>button:last-child]:hidden",
            "max-lg:!fixed max-lg:!inset-0 max-lg:!left-0 max-lg:!right-0 max-lg:!top-0 max-lg:!bottom-0 max-lg:!h-[100svh] max-lg:!max-h-[100svh] max-lg:!w-full max-lg:!max-w-none max-lg:!rounded-none max-lg:!border-0",
            desktopExpanded
              ? "lg:!fixed lg:!inset-y-4 lg:!right-4 lg:!top-4 lg:!bottom-4 lg:!left-auto lg:!h-auto lg:!max-h-[calc(100dvh-2rem)] lg:!w-[min(100vw-2rem,56rem)] lg:!max-w-[min(100vw-2rem,56rem)] lg:rounded-[16px] lg:border-0 lg:!shadow-2xl"
              : "lg:h-full lg:max-h-dvh lg:inset-y-3 lg:right-3 lg:!h-[calc(100dvh-1.5rem)] lg:w-[min(100vw-1.5rem,420px)] lg:rounded-[16px] lg:border-0 lg:!shadow-2xl",
          )}
        >
          <SheetTitle className="sr-only">{t('sidebar.chatWithUs')}</SheetTitle>
          <SupportChatPanel
            layout="sheet"
            sheetOpen={open}
            onClose={() => setOpen(false)}
            desktopExpanded={desktopExpanded}
            onDesktopExpandedChange={setDesktopExpanded}
            className="h-full min-h-0"
          />
        </SheetContent>
      </Sheet>
    </>
  );
}
