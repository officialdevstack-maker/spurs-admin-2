import { NextResponse } from "next/server";

import { requirePermission, requireRecentAuth } from "@/lib/admin-guard";
import {
  getPayProviderSettings,
  savePayProviderSettings,
} from "@/lib/pay-provider-settings";

export async function GET(request: Request) {
  try {
    const guard = await requirePermission(request, "pay.providers.manage");
    if ("error" in guard) return guard.error;
    return NextResponse.json({ data: await getPayProviderSettings() });
  } catch (error) {
    console.error("Could not load Pay provider settings:", error);
    return NextResponse.json(
      { message: "Provider settings are unavailable." },
      { status: 503 },
    );
  }
}

export async function PUT(request: Request) {
  try {
    const guard = await requirePermission(request, "pay.providers.manage");
    if ("error" in guard) return guard.error;
    const stepUpError = requireRecentAuth(guard.admin, "/pay/providers");
    if (stepUpError) return stepUpError;

    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ message: "Invalid body." }, { status: 422 });
    }

    const values = body as Record<string, unknown>;
    const reason = typeof values.reason === "string" ? values.reason.trim() : "";
    if (!reason || reason.length > 1000) {
      return NextResponse.json(
        { message: "Enter a reason for changing Pay provider settings." },
        { status: 422 },
      );
    }
    if (
      values.provider !== "sandbox" &&
      values.provider !== "flutterwave" &&
      values.provider !== "paymentpoint"
    ) {
      return NextResponse.json({ message: "Unsupported provider." }, { status: 422 });
    }
    const providers = values.providers;
    if (
      !providers ||
      typeof providers !== "object" ||
      Array.isArray(providers) ||
      !("flutterwave" in providers) ||
      !("paymentpoint" in providers)
    ) {
      return NextResponse.json({ message: "Provider assignments are required." }, { status: 422 });
    }
    const assignments = providers as Record<string, unknown>;
    const validAssignment = (value: unknown, supported: string[]) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return false;
      const item = value as Record<string, unknown>;
      return typeof item.enabled === "boolean" &&
        Array.isArray(item.methods) &&
        item.methods.every((method) => typeof method === "string" && supported.includes(method)) &&
        new Set(item.methods).size === item.methods.length;
    };
    if (
      !validAssignment(assignments.flutterwave, ["bank_transfer", "card", "ussd"]) ||
      !validAssignment(assignments.paymentpoint, ["bank_transfer"])
    ) {
      return NextResponse.json(
        { message: "Choose only payment methods supported by each provider." },
        { status: 422 },
      );
    }
    const flutterwaveAssignment = assignments.flutterwave as { enabled: boolean; methods: string[] };
    const paymentpointAssignment = assignments.paymentpoint as { enabled: boolean; methods: string[] };
    if (paymentpointAssignment.enabled && paymentpointAssignment.methods.length === 0) {
      paymentpointAssignment.methods = ["bank_transfer"];
    }
    if (flutterwaveAssignment.enabled && flutterwaveAssignment.methods.length === 0) {
      return NextResponse.json(
        { message: "Choose at least one Flutterwave payment method in Settings before enabling it." },
        { status: 422 },
      );
    }
    if (
      (flutterwaveAssignment.enabled || paymentpointAssignment.enabled) &&
      !process.env.ACCOUNTS_INTERNAL_SECRET?.trim()
    ) {
      return NextResponse.json(
        { message: "Configure the Accounts internal secret in Admin 2 before enabling a payment provider." },
        { status: 422 },
      );
    }
    const missingWalletConfig = [
      !process.env.WALLET_API_URL?.trim() && "WALLET_API_URL",
      !process.env.WALLET_INTERNAL_SECRET?.trim() && "WALLET_INTERNAL_SECRET",
    ].filter((key): key is string => Boolean(key));
    if ((flutterwaveAssignment.enabled || paymentpointAssignment.enabled) && missingWalletConfig.length) {
      return NextResponse.json(
        {
          message: `Set ${missingWalletConfig.join(" and ")} in the Admin 2 deployment environment and redeploy before enabling bank-transfer funding. In Vercel, check the Admin 2 project and the environment used by this deployment.`,
        },
        { status: 422 },
      );
    }
    if (
      (flutterwaveAssignment.enabled || paymentpointAssignment.enabled) &&
      !process.env.PAY_API_URL?.trim()
    ) {
      return NextResponse.json(
        { message: "Configure PAY_API_URL before enabling provider webhooks." },
        { status: 422 },
      );
    }
    if (
      flutterwaveAssignment.methods.some((method) => method === "card" || method === "ussd") &&
      !process.env.WALLET_APP_URL?.trim()
    ) {
      return NextResponse.json(
        { message: "Configure WALLET_APP_URL before enabling Flutterwave card or USSD checkout." },
        { status: 422 },
      );
    }
    if (paymentpointAssignment.enabled && !process.env.PAY_API_URL?.trim()) {
      return NextResponse.json(
        { message: "Configure PAY_API_URL in Admin 2 before enabling PaymentPoint webhooks." },
        { status: 422 },
      );
    }
    if (
      (values.secretKey !== undefined && typeof values.secretKey !== "string") ||
      (values.webhookSecret !== undefined && typeof values.webhookSecret !== "string") ||
      (values.clearSecretKey !== undefined && typeof values.clearSecretKey !== "boolean") ||
      (values.clearWebhookSecret !== undefined &&
        typeof values.clearWebhookSecret !== "boolean") ||
      (values.paymentpointApiKey !== undefined && typeof values.paymentpointApiKey !== "string") ||
      (values.paymentpointApiSecret !== undefined && typeof values.paymentpointApiSecret !== "string") ||
      (values.paymentpointBusinessId !== undefined && typeof values.paymentpointBusinessId !== "string") ||
      (values.paymentpointWebhookSecret !== undefined && typeof values.paymentpointWebhookSecret !== "string") ||
      (values.clearPaymentpointApiKey !== undefined && typeof values.clearPaymentpointApiKey !== "boolean") ||
      (values.clearPaymentpointApiSecret !== undefined && typeof values.clearPaymentpointApiSecret !== "boolean") ||
      (values.clearPaymentpointBusinessId !== undefined && typeof values.clearPaymentpointBusinessId !== "boolean") ||
      (values.clearPaymentpointWebhookSecret !== undefined &&
        typeof values.clearPaymentpointWebhookSecret !== "boolean") ||
      (values.serviceClients !== undefined && typeof values.serviceClients !== "string")
    ) {
      return NextResponse.json({ message: "Invalid provider credentials." }, { status: 422 });
    }

    const secretKey = typeof values.secretKey === "string" ? values.secretKey.trim() : "";
    const webhookSecret =
      typeof values.webhookSecret === "string" ? values.webhookSecret.trim() : "";
    const paymentpointApiKey =
      typeof values.paymentpointApiKey === "string" ? values.paymentpointApiKey.trim() : "";
    const paymentpointApiSecret =
      typeof values.paymentpointApiSecret === "string" ? values.paymentpointApiSecret.trim() : "";
    const paymentpointBusinessId =
      typeof values.paymentpointBusinessId === "string" ? values.paymentpointBusinessId.trim() : "";
    const paymentpointWebhookSecret =
      typeof values.paymentpointWebhookSecret === "string"
        ? values.paymentpointWebhookSecret.trim()
        : "";
    const serviceClients = typeof values.serviceClients === "string" ? values.serviceClients.trim() : "";
    const clearSecretKey = values.clearSecretKey === true;
    const clearWebhookSecret = values.clearWebhookSecret === true;
    const clearPaymentpointApiKey = values.clearPaymentpointApiKey === true;
    const clearPaymentpointApiSecret = values.clearPaymentpointApiSecret === true;
    const clearPaymentpointBusinessId = values.clearPaymentpointBusinessId === true;
    const clearPaymentpointWebhookSecret = values.clearPaymentpointWebhookSecret === true;

    if (
      secretKey.length > 2048 ||
      webhookSecret.length > 2048 ||
      paymentpointApiKey.length > 2048 ||
      paymentpointApiSecret.length > 2048 ||
      paymentpointBusinessId.length > 2048 ||
      paymentpointWebhookSecret.length > 2048 ||
      serviceClients.length > 8192 ||
      (secretKey && clearSecretKey) ||
      (webhookSecret && clearWebhookSecret) ||
      (paymentpointApiKey && clearPaymentpointApiKey) ||
      (paymentpointApiSecret && clearPaymentpointApiSecret) ||
      (paymentpointBusinessId && clearPaymentpointBusinessId) ||
      (paymentpointWebhookSecret && clearPaymentpointWebhookSecret)
    ) {
      return NextResponse.json(
        { message: "Credential values are invalid or too long." },
        { status: 422 },
      );
    }

    if (serviceClients) {
      try {
        const validated = serviceClients
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean)
          .map((entry) => {
            const [clientId, product, extra] = entry.split("=").map((part) => part.trim());
            if (!clientId || !product || extra !== undefined) {
              throw new Error(`Invalid grant: ${entry}`);
            }
            if (!/^[A-Za-z0-9._-]{1,64}$/.test(clientId)) {
              throw new Error(`Invalid client ID: ${clientId}`);
            }
            if (product !== "wallet") {
              throw new Error(`Unsupported product: ${product}`);
            }
            if (clientId === "pay") {
              throw new Error("Pay cannot be granted service access.");
            }
            return `${clientId}=${product}`;
          })
          .join(",");
        if (validated !== serviceClients.replace(/\s+/g, "")) {
          throw new Error("Service client entries are invalid.");
        }
      } catch {
        return NextResponse.json(
          { message: "Service client grants are invalid. Use clientId=wallet entries." },
          { status: 422 },
        );
      }
    }

    if (flutterwaveAssignment.enabled) {
      const current = await getPayProviderSettings();
      const hasSecretKey = secretKey.length > 0 || (current.flutterwaveSecretKeySet && !clearSecretKey);
      const hasWebhookSecret =
        webhookSecret.length > 0 ||
        (current.flutterwaveWebhookSecretSet && !clearWebhookSecret);
      if (!hasSecretKey || !hasWebhookSecret) {
        return NextResponse.json(
          { message: "Flutterwave requires both credentials before it can be enabled." },
          { status: 422 },
        );
      }
    }
    if (paymentpointAssignment.enabled) {
      const current = await getPayProviderSettings();
      const hasApiKey = paymentpointApiKey.length > 0 ||
        (current.paymentpointApiKeySet && !clearPaymentpointApiKey);
      const hasApiSecret = paymentpointApiSecret.length > 0 ||
        (current.paymentpointApiSecretSet && !clearPaymentpointApiSecret);
      const hasBusinessId = paymentpointBusinessId.length > 0 ||
        (current.paymentpointBusinessIdSet && !clearPaymentpointBusinessId);
      const hasWebhookSecret = paymentpointWebhookSecret.length > 0 ||
        (current.paymentpointWebhookSecretSet && !clearPaymentpointWebhookSecret) ||
        (hasApiSecret && !clearPaymentpointApiSecret);
      if (!hasApiKey || !hasApiSecret || !hasBusinessId || !hasWebhookSecret) {
        return NextResponse.json(
          { message: "PaymentPoint requires an API key, API secret, and business ID before it can be enabled." },
          { status: 422 },
        );
      }
    }

    await savePayProviderSettings(
      {
        provider: flutterwaveAssignment.enabled
          ? "flutterwave"
          : paymentpointAssignment.enabled
            ? "paymentpoint"
            : "sandbox",
        providers: {
          flutterwave: {
            enabled: flutterwaveAssignment.enabled,
            methods: flutterwaveAssignment.methods as ("bank_transfer" | "card" | "ussd")[],
          },
          paymentpoint: {
            enabled: paymentpointAssignment.enabled,
            methods: paymentpointAssignment.methods as ("bank_transfer" | "card" | "ussd")[],
          },
        },
        secretKey,
        webhookSecret,
        paymentpointApiKey,
        paymentpointApiSecret,
        paymentpointBusinessId,
        paymentpointWebhookSecret,
        clearSecretKey,
        clearWebhookSecret,
        clearPaymentpointApiKey,
        clearPaymentpointApiSecret,
        clearPaymentpointBusinessId,
        clearPaymentpointWebhookSecret,
        serviceClients,
      },
      { admin: guard.admin, request, reason },
    );
    return NextResponse.json({ data: await getPayProviderSettings() });
  } catch (error) {
    console.error("Could not save Pay provider settings:", error);
    if (
      error instanceof Error &&
      error.message === "SETTINGS_ENCRYPTION_KEY must be 32 bytes, base64-encoded"
    ) {
      return NextResponse.json(
        {
          message:
            "Admin 2's SETTINGS_ENCRYPTION_KEY is missing or invalid. Configure a stable 32-byte base64 key in the server environment and redeploy.",
        },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { message: "Could not save provider settings." },
      { status: 503 },
    );
  }
}
