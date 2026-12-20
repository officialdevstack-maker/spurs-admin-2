"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getPayProviderSettings,
  updatePayProviderSettings,
  type PayProviderSettings,
} from "@/lib/admin-api";

type ProviderId = keyof PayProviderSettings["providers"];
type Method = "bank_transfer" | "card" | "ussd";

const METHODS: { id: Method; label: string }[] = [
  { id: "bank_transfer", label: "Bank transfer" },
  { id: "card", label: "Card" },
  { id: "ussd", label: "USSD" },
];

export default function PaymentMethodsSettings() {
  const [settings, setSettings] = React.useState<PayProviderSettings | null>(null);
  const [reason, setReason] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    getPayProviderSettings()
      .then((value) => {
        if (active) setSettings(value);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load payment methods.");
      });
    return () => {
      active = false;
    };
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await updatePayProviderSettings({
        provider: settings.providers.flutterwave.enabled
          ? "flutterwave"
          : settings.providers.paymentpoint.enabled
            ? "paymentpoint"
            : "sandbox",
        providers: settings.providers,
        reason,
      });
      setSettings(saved);
      setReason("");
      toast.success("Payment method settings saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save payment methods.");
    } finally {
      setSaving(false);
    }
  }

  if (!settings) {
    return error
      ? <p role="alert" className="text-sm text-destructive">{error}</p>
      : <Skeleton className="h-80 w-full" />;
  }

  function toggleMethod(provider: ProviderId, method: Method, checked: boolean) {
    setSettings((current) => {
      if (!current) return current;
      const config = current.providers[provider];
      const methods = checked
        ? [...config.methods, method]
        : config.methods.filter((item) => item !== method);
      return {
        ...current,
        providers: {
          ...current.providers,
          [provider]: { ...config, methods },
        },
      };
    });
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Payment methods by provider</CardTitle>
          <CardDescription>
            Choose the methods each enabled gateway can accept. Provider credentials and enablement
            remain under Pay providers.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {(["flutterwave", "paymentpoint"] as const).map((provider) => {
            const supported = provider === "flutterwave"
              ? METHODS
              : METHODS.filter((method) => method.id === "bank_transfer");
            const config = settings.providers[provider];
            return (
              <fieldset key={provider} className="space-y-3 border-t pt-5 first:border-0 first:pt-0">
                <legend className="text-sm font-semibold">
                  {provider === "flutterwave" ? "Flutterwave" : "PaymentPoint"}
                  {!config.enabled && <span className="ml-2 font-normal text-muted-foreground">(disabled)</span>}
                </legend>
                <div className="flex flex-wrap gap-x-6 gap-y-3">
                  {supported.map(({ id, label }) => (
                    <label key={id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={config.methods.includes(id)}
                        disabled={saving || (
                          config.enabled &&
                          config.methods.length === 1 &&
                          config.methods.includes(id)
                        )}
                        onChange={(event) => toggleMethod(provider, id, event.target.checked)}
                      />
                      {label}
                    </label>
                  ))}
                </div>
                {provider === "paymentpoint" && (
                  <p className="text-xs text-muted-foreground">
                    Card and USSD are not available for PaymentPoint in this integration.
                  </p>
                )}
              </fieldset>
            );
          })}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </CardContent>
      </Card>

      <div className="space-y-2">
        <Label htmlFor="payment-method-reason">Reason for this change</Label>
        <textarea
          id="payment-method-reason"
          className="min-h-20 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
          required
          maxLength={1000}
          value={reason}
          disabled={saving}
          onChange={(event) => setReason(event.target.value)}
        />
      </div>
      <Button type="submit" disabled={saving}>
        {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
        {saving ? "Saving..." : "Save payment methods"}
      </Button>
    </form>
  );
}
