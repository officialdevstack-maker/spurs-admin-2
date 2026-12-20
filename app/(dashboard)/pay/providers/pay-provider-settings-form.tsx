"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getPayProviderSettings,
  updatePayProviderSettings,
  type PayProviderSettings,
} from "@/lib/admin-api";

const message = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong.";

type PaymentPointDraft = {
  apiKey: string;
  apiSecret: string;
  businessId: string;
  webhookSecret: string;
};

type PaymentPointClear = Record<keyof PaymentPointDraft, boolean>;

export default function PayProviderSettingsForm() {
  const [settings, setSettings] = React.useState<PayProviderSettings | null>(null);
  const [secretKey, setSecretKey] = React.useState("");
  const [webhookSecret, setWebhookSecret] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [clearSecretKey, setClearSecretKey] = React.useState(false);
  const [clearWebhookSecret, setClearWebhookSecret] = React.useState(false);
  const [paymentpoint, setPaymentpoint] = React.useState<PaymentPointDraft>({
    apiKey: "",
    apiSecret: "",
    businessId: "",
    webhookSecret: "",
  });
  const [clearPaymentpoint, setClearPaymentpoint] = React.useState<PaymentPointClear>({
    apiKey: false,
    apiSecret: false,
    businessId: false,
    webhookSecret: false,
  });
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    getPayProviderSettings()
      .then((value) => {
        if (active) setSettings(value);
      })
      .catch((cause) => {
        if (active) setError(message(cause));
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
        secretKey: secretKey || undefined,
        webhookSecret: webhookSecret || undefined,
        paymentpointApiKey: paymentpoint.apiKey || undefined,
        paymentpointApiSecret: paymentpoint.apiSecret || undefined,
        paymentpointBusinessId: paymentpoint.businessId || undefined,
        paymentpointWebhookSecret: paymentpoint.webhookSecret || undefined,
        clearSecretKey,
        clearWebhookSecret,
        clearPaymentpointApiKey: clearPaymentpoint.apiKey,
        clearPaymentpointApiSecret: clearPaymentpoint.apiSecret,
        clearPaymentpointBusinessId: clearPaymentpoint.businessId,
        clearPaymentpointWebhookSecret: clearPaymentpoint.webhookSecret,
      });
      setSettings(saved);
      setSecretKey("");
      setWebhookSecret("");
      setReason("");
      setClearSecretKey(false);
      setClearWebhookSecret(false);
      setPaymentpoint({ apiKey: "", apiSecret: "", businessId: "", webhookSecret: "" });
      setClearPaymentpoint({ apiKey: false, apiSecret: false, businessId: false, webhookSecret: false });
      toast.success("Pay provider settings saved.");
    } catch (cause) {
      setError(message(cause));
    } finally {
      setSaving(false);
    }
  }

  if (!settings) {
    return error ? (
      <p role="alert" className="text-sm text-destructive">{error}</p>
    ) : (
      <Skeleton className="h-96 w-full" />
    );
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Providers and payment methods</CardTitle>
          <CardDescription>
            Enable providers independently and choose which payment methods each one handles.
            Credentials are encrypted in Admin and delivered only to the Pay server.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <fieldset className="space-y-4">
            <legend className="text-sm font-medium">Flutterwave</legend>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.providers.flutterwave.enabled}
                disabled={saving}
                onChange={(event) => setSettings({
                  ...settings,
                  providers: {
                    ...settings.providers,
                    flutterwave: { ...settings.providers.flutterwave, enabled: event.target.checked },
                  },
                })}
              />
              Enable Flutterwave
            </label>
            <div className="flex flex-wrap gap-4 pl-6">
              {(["bank_transfer", "card", "ussd"] as const).map((method) => (
                <label key={method} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings.providers.flutterwave.methods.includes(method)}
                    disabled={saving || !settings.providers.flutterwave.enabled}
                    onChange={(event) => {
                      const methods = settings.providers.flutterwave.methods;
                      setSettings({
                        ...settings,
                        providers: {
                          ...settings.providers,
                          flutterwave: {
                            ...settings.providers.flutterwave,
                            methods: event.target.checked
                              ? [...methods, method]
                              : methods.filter((value) => value !== method),
                          },
                        },
                      });
                    }}
                  />
                  {method === "bank_transfer" ? "Bank transfer" : method.toUpperCase()}
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="space-y-4 border-t pt-5">
            <legend className="text-sm font-medium">PaymentPoint</legend>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={settings.providers.paymentpoint.enabled}
                disabled={saving}
                onChange={(event) => setSettings({
                  ...settings,
                  providers: {
                    ...settings.providers,
                    paymentpoint: {
                      ...settings.providers.paymentpoint,
                      enabled: event.target.checked,
                      methods: event.target.checked
                        ? ["bank_transfer"]
                        : settings.providers.paymentpoint.methods,
                    },
                  },
                })}
              />
              Enable PaymentPoint
            </label>
            <div className="flex flex-wrap gap-4 pl-6">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={settings.providers.paymentpoint.methods.includes("bank_transfer")}
                  disabled={saving || !settings.providers.paymentpoint.enabled}
                  onChange={(event) => setSettings({
                    ...settings,
                    providers: {
                      ...settings.providers,
                      paymentpoint: {
                        ...settings.providers.paymentpoint,
                        methods: event.target.checked ? ["bank_transfer"] : [],
                      },
                    },
                  })}
                />
                Bank transfer
              </label>
              <span className="text-sm text-muted-foreground">
                Card and USSD are unavailable until PaymentPoint’s API contract is verified.
              </span>
            </div>
          </fieldset>

          <div className="space-y-5 border-t pt-5">
            <h3 className="text-sm font-medium">Flutterwave credentials</h3>
            <p className="text-sm text-muted-foreground">
              Both credentials are required before Flutterwave can be activated. Leave a field
              blank to keep its saved value.
            </p>
            <div className="space-y-2">
              <Label htmlFor="flutterwave-webhook-url">Flutterwave webhook URL</Label>
              <Input
                id="flutterwave-webhook-url"
                readOnly
                value={settings.flutterwaveWebhookUrl || "Save Flutterwave credentials to generate the URL"}
              />
              <p className="text-xs text-muted-foreground">
                Configure this URL in Flutterwave. Treat its token as a secret.
              </p>
            </div>
              <div className="space-y-2">
                <Label htmlFor="flutterwave-secret-key">Flutterwave secret key</Label>
                <Input
                  id="flutterwave-secret-key"
                  type="password"
                  autoComplete="new-password"
                  placeholder={settings.flutterwaveSecretKeySet ? "Saved" : "Enter secret key"}
                  value={secretKey}
                  disabled={saving || clearSecretKey}
                  onChange={(event) => setSecretKey(event.target.value)}
                />
                {settings.flutterwaveSecretKeySet && (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={clearSecretKey}
                      disabled={saving}
                      onChange={(event) => {
                        setClearSecretKey(event.target.checked);
                        if (event.target.checked) setSecretKey("");
                      }}
                    />
                    Remove the saved secret key
                  </label>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="flutterwave-webhook-secret">Webhook signing secret</Label>
                <Input
                  id="flutterwave-webhook-secret"
                  type="password"
                  autoComplete="new-password"
                  placeholder={settings.flutterwaveWebhookSecretSet ? "Saved" : "Enter webhook signing secret"}
                  value={webhookSecret}
                  disabled={saving || clearWebhookSecret}
                  onChange={(event) => setWebhookSecret(event.target.value)}
                />
                {settings.flutterwaveWebhookSecretSet && (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={clearWebhookSecret}
                      disabled={saving}
                      onChange={(event) => {
                        setClearWebhookSecret(event.target.checked);
                        if (event.target.checked) setWebhookSecret("");
                      }}
                    />
                    Remove the saved webhook secret
                  </label>
                )}
              </div>
          </div>

          <div className="space-y-5 border-t pt-5">
            <h3 className="text-sm font-medium">PaymentPoint credentials</h3>
            <p className="text-sm text-muted-foreground">
              PaymentPoint uses dynamic virtual accounts for checkout. Leave saved fields blank to keep them.
              The API secret is used to verify webhooks unless you enter a separate signing secret.
            </p>
            <div className="space-y-2">
              <Label htmlFor="paymentpoint-webhook-url">PaymentPoint webhook URL</Label>
              <Input
                id="paymentpoint-webhook-url"
                readOnly
                value={settings.paymentpointWebhookUrl || "Save PaymentPoint API credentials to generate the URL"}
              />
              <p className="text-xs text-muted-foreground">
                Copy this URL into the PaymentPoint dashboard. It contains the webhook token; treat it as a secret.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="paymentpoint-api-key">API key</Label>
              <Input
                id="paymentpoint-api-key"
                type="password"
                autoComplete="new-password"
                placeholder={settings.paymentpointApiKeySet ? "Saved" : "Enter API key"}
                value={paymentpoint.apiKey}
                disabled={saving || clearPaymentpoint.apiKey}
                onChange={(event) => setPaymentpoint({ ...paymentpoint, apiKey: event.target.value })}
              />
              {settings.paymentpointApiKeySet && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={clearPaymentpoint.apiKey}
                    disabled={saving}
                    onChange={(event) => {
                      setClearPaymentpoint({ ...clearPaymentpoint, apiKey: event.target.checked });
                      if (event.target.checked) setPaymentpoint({ ...paymentpoint, apiKey: "" });
                    }}
                  />
                  Remove the saved API key
                </label>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="paymentpoint-api-secret">API secret</Label>
              <Input
                id="paymentpoint-api-secret"
                type="password"
                autoComplete="new-password"
                placeholder={settings.paymentpointApiSecretSet ? "Saved" : "Enter API secret"}
                value={paymentpoint.apiSecret}
                disabled={saving || clearPaymentpoint.apiSecret}
                onChange={(event) => setPaymentpoint({ ...paymentpoint, apiSecret: event.target.value })}
              />
              {settings.paymentpointApiSecretSet && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={clearPaymentpoint.apiSecret}
                    disabled={saving}
                    onChange={(event) => {
                      setClearPaymentpoint({ ...clearPaymentpoint, apiSecret: event.target.checked });
                      if (event.target.checked) setPaymentpoint({ ...paymentpoint, apiSecret: "" });
                    }}
                  />
                  Remove the saved API secret
                </label>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="paymentpoint-business-id">Business ID</Label>
              <Input
                id="paymentpoint-business-id"
                type="password"
                autoComplete="new-password"
                placeholder={settings.paymentpointBusinessIdSet ? "Saved" : "Enter business ID"}
                value={paymentpoint.businessId}
                disabled={saving || clearPaymentpoint.businessId}
                onChange={(event) => setPaymentpoint({ ...paymentpoint, businessId: event.target.value })}
              />
              {settings.paymentpointBusinessIdSet && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={clearPaymentpoint.businessId}
                    disabled={saving}
                    onChange={(event) => {
                      setClearPaymentpoint({ ...clearPaymentpoint, businessId: event.target.checked });
                      if (event.target.checked) setPaymentpoint({ ...paymentpoint, businessId: "" });
                    }}
                  />
                  Remove the saved business ID
                </label>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="paymentpoint-webhook-secret">Webhook signing secret (optional)</Label>
              <Input
                id="paymentpoint-webhook-secret"
                type="password"
                autoComplete="new-password"
                placeholder={settings.paymentpointWebhookSecretSet ? "Saved" : "Uses API secret by default"}
                value={paymentpoint.webhookSecret}
                disabled={saving || clearPaymentpoint.webhookSecret}
                onChange={(event) => setPaymentpoint({ ...paymentpoint, webhookSecret: event.target.value })}
              />
              {settings.paymentpointWebhookSecretSet && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={clearPaymentpoint.webhookSecret}
                    disabled={saving}
                    onChange={(event) => {
                      setClearPaymentpoint({ ...clearPaymentpoint, webhookSecret: event.target.checked });
                      if (event.target.checked) setPaymentpoint({ ...paymentpoint, webhookSecret: "" });
                    }}
                  />
                  Remove the saved webhook signing secret
                </label>
              )}
            </div>
          </div>

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </CardContent>
      </Card>

      <div className="space-y-2">
        <Label htmlFor="pay-provider-reason">Reason for this change</Label>
        <textarea
          id="pay-provider-reason"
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
        {saving ? "Saving..." : "Save provider settings"}
      </Button>
    </form>
  );
}
