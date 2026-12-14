import { redirect } from "next/navigation";

import { TelegramNotificationSettings } from "@/features/profile/components/telegram-notification-settings";
import { getTelegramNotificationSettings } from "@/features/profile/telegram-notification-action";

export default async function TelegramNotificationsPage() {
  const settings = await getTelegramNotificationSettings();
  if (!settings) redirect("/login");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">
          Notifikasi Telegram
        </h1>
        <p className="text-muted-foreground">
          Tautkan Telegram, lalu pilih instrumen dan strategi trading yang
          sinyalnya ingin kamu terima.
        </p>
      </header>
      <TelegramNotificationSettings
        key={`${settings.linked}-${settings.enabled}-${settings.strategies.join(",")}-${settings.symbols.join(",")}`}
        initialSettings={settings}
      />
    </div>
  );
}
