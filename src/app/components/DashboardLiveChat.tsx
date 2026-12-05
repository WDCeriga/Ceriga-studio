"use client";

import { useState } from "react";
import { Sheet, SheetContent, SheetTitle } from "./ui/sheet";
import { SupportChatPanel } from "./SupportChatPanel";
import { cn } from "./ui/utils";

/**
 * Support chat sheet. The launcher lives in the sidebar (see SidebarLayout), so nothing floats over page content.
 */
export function DashboardLiveChat({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const setOpen = onOpenChange;
  const [desktopExpanded, setDesktopExpanded] = useState(false);

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          forceMount
          side="right"
          className={cn(
            "flex flex-col gap-0 overflow-hidden bg-[#161618] p-0 text-[#F0EEEE] [&>button:last-child]:hidden",
            "max-lg:!fixed max-lg:!inset-0 max-lg:!left-0 max-lg:!right-0 max-lg:!top-0 max-lg:!bottom-0 max-lg:!h-[100svh] max-lg:!max-h-[100svh] max-lg:!w-full max-lg:!max-w-none max-lg:!rounded-none max-lg:!border-0",
            desktopExpanded
              ? "lg:!fixed lg:!inset-y-4 lg:!right-4 lg:!top-4 lg:!bottom-4 lg:!left-auto lg:!h-auto lg:!max-h-[calc(100dvh-2rem)] lg:!w-[min(100vw-2rem,56rem)] lg:!max-w-[min(100vw-2rem,56rem)] lg:rounded-[6px] lg:border lg:border-[#252528] lg:!shadow-2xl"
              : "lg:h-full lg:max-h-dvh lg:w-[min(100vw-1rem,400px)] lg:border-l lg:border-[#252528]",
          )}
        >
          <SheetTitle className="sr-only">Chat with us</SheetTitle>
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
