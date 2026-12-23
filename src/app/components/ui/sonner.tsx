"use client";

import { useCerigaTranslation } from '../../i18n/i18n';

import { useTheme } from "next-themes";
import { Toaster as Sonner, ToasterProps } from "sonner";
import { detectBuilderDevice } from "../builder/shell/builderDevice";

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();
  const { t, label } = useCerigaTranslation();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
        } as React.CSSProperties
      }
      // On an iPad the bottom-right corner holds the Builder panel and canvas tools, so notices appear at the top.
      {...(typeof window !== "undefined" && detectBuilderDevice() === "tablet" ? { position: "top-center" as const } : {})}
      {...props}
      containerAriaLabel={props.containerAriaLabel ? label(props.containerAriaLabel) : t('nav.notifications')}
      toastOptions={{ ...props.toastOptions, closeButtonAriaLabel: props.toastOptions?.closeButtonAriaLabel ? label(props.toastOptions.closeButtonAriaLabel) : t('common.close') }}
    />
  );
};

export { Toaster };
