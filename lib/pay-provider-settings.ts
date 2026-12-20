import "server-only";

import type { PoolClient } from "pg";

import { insertAdminAudit } from "@/lib/admin-audit";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getPool } from "@/lib/db";
import type { SessionUser } from "@/lib/session";
import { getActivePolicy } from "@/lib/pay-policy";
import { getServiceClientsEnv } from "@/lib/pay-service-clients";

export type PayProvider = "sandbox" | "flutterwave" | "paymentpoint";
export type PayMethod = "bank_transfer" | "card" | "ussd";

type ProviderConfiguration = {
  flutterwave: { enabled: boolean; methods: PayMethod[] };
  paymentpoint: { enabled: boolean; methods: PayMethod[] };
};

const SERVICE_CLIENT_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

function normaliseServiceClients(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    return value.filter((entry): entry is string => typeof entry === "string").join(",");
  }
  return "";
}

function validateServiceClientValue(value: string): string {
  const cleaned = value.trim();
  if (!cleaned) return "";

  for (const entry of cleaned.split(",").map((item) => item.trim()).filter(Boolean)) {
    const [clientId, product, extra] = entry.split("=").map((part) => part.trim());
    if (!clientId || !product || extra !== undefined) {
      throw new Error(`Invalid service client grant "${entry}". Use clientId=product.`);
    }
    if (!SERVICE_CLIENT_ID_PATTERN.test(clientId)) {
      throw new Error(`Invalid service client ID "${clientId}".`);
    }
    if (product !== "wallet") {
      throw new Error(`Service client "${clientId}" cannot act as "${product}".`);
    }
    if (clientId === "pay") {
      throw new Error('The Pay client cannot be granted service access.');
    }
  }

  return cleaned;
}

function storedCredential(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new Error("Stored Pay credentials have an invalid format");
  return value;
}

type StoredPayProviderSettings = {
  provider?: PayProvider;
  providers?: Partial<Record<"flutterwave" | "paymentpoint", { enabled?: boolean; methods?: PayMethod[] }>>;
  flutterwaveSecretKeyEnc?: string;
  flutterwaveWebhookSecretEnc?: string;
  paymentpointApiKeyEnc?: string;
  paymentpointApiSecretEnc?: string;
  paymentpointBusinessIdEnc?: string;
  paymentpointWebhookSecretEnc?: string;
  serviceClients?: string;
};

export type PayProviderSettings = {
  provider: PayProvider;
  providers: ProviderConfiguration;
  flutterwaveSecretKeySet: boolean;
  flutterwaveWebhookSecretSet: boolean;
  paymentpointApiKeySet: boolean;
  paymentpointApiSecretSet: boolean;
  paymentpointBusinessIdSet: boolean;
  paymentpointWebhookSecretSet: boolean;
  flutterwaveWebhookUrl: string;
  paymentpointWebhookUrl: string;
  serviceClients: string;
};

function storedProviders(value: unknown): StoredPayProviderSettings["providers"] {
  if (value === undefined) return undefined;
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Stored Pay provider assignments have an invalid format");
  }
  const record = value as Record<string, unknown>;
  const result: NonNullable<StoredPayProviderSettings["providers"]> = {};
  for (const id of ["flutterwave", "paymentpoint"] as const) {
    const raw = record[id];
    if (raw === undefined) continue;
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      throw new Error("Stored Pay provider assignments have an invalid format");
    }
    const assignment = raw as Record<string, unknown>;
    const supported: PayMethod[] = id === "flutterwave"
      ? ["bank_transfer", "card", "ussd"]
      : ["bank_transfer"];
    if (
      (assignment.enabled !== undefined && typeof assignment.enabled !== "boolean") ||
      (assignment.methods !== undefined &&
        (!Array.isArray(assignment.methods) ||
          !assignment.methods.every(
            (method): method is PayMethod => typeof method === "string" && supported.includes(method as PayMethod),
          )))
    ) {
      throw new Error("Stored Pay provider assignments have an invalid format");
    }
    result[id] = {
      ...(typeof assignment.enabled === "boolean" ? { enabled: assignment.enabled } : {}),
      ...(Array.isArray(assignment.methods) ? { methods: assignment.methods as PayMethod[] } : {}),
    };
  }
  return result;
}

async function readStored(client?: PoolClient): Promise<StoredPayProviderSettings> {
  const result = client
    ? await client.query<{ value: unknown }>("select value from settings where key = 'pay'")
    : await getPool().query<{ value: unknown }>("select value from settings where key = 'pay'");
  const { rows } = result;
  const value = rows[0]?.value;
  if (value === undefined || value === null) return {};
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Stored Pay settings have an invalid format");
  }

  const stored = value as Record<string, unknown>;
  const provider = stored.provider;
  if (
    provider !== undefined &&
    provider !== "sandbox" &&
    provider !== "flutterwave" &&
    provider !== "paymentpoint"
  ) {
    throw new Error("Stored Pay provider is not supported");
  }

  const encryptedSecretKey = storedCredential(stored.flutterwaveSecretKeyEnc);
  const encryptedWebhookSecret = storedCredential(stored.flutterwaveWebhookSecretEnc);
  const paymentpointApiKeyEnc = storedCredential(stored.paymentpointApiKeyEnc);
  const paymentpointApiSecretEnc = storedCredential(stored.paymentpointApiSecretEnc);
  const paymentpointBusinessIdEnc = storedCredential(stored.paymentpointBusinessIdEnc);
  const paymentpointWebhookSecretEnc = storedCredential(stored.paymentpointWebhookSecretEnc);

  const serviceClients = normaliseServiceClients(stored.serviceClients);
  const providers = storedProviders(stored.providers);

  return {
    provider,
    providers,
    flutterwaveSecretKeyEnc: encryptedSecretKey,
    flutterwaveWebhookSecretEnc: encryptedWebhookSecret,
    paymentpointApiKeyEnc,
    paymentpointApiSecretEnc,
    paymentpointBusinessIdEnc,
    paymentpointWebhookSecretEnc,
    serviceClients,
  };
}

function publicSettings(stored: StoredPayProviderSettings): PayProviderSettings {
  const { provider, flutterwaveSecretKeyEnc, flutterwaveWebhookSecretEnc, serviceClients } = stored;
  const legacyEnabled: "flutterwave" | "paymentpoint" | null =
    provider === "flutterwave" || provider === "paymentpoint" ? provider : null;
  const methodsFor = (id: "flutterwave" | "paymentpoint", supported: PayMethod[]): PayMethod[] => {
    const raw = stored.providers?.[id]?.methods;
    return Array.isArray(raw)
      ? raw.filter((method): method is PayMethod => supported.includes(method as PayMethod))
      : id === legacyEnabled ? ["bank_transfer"] : [];
  };
  return {
    provider: provider ?? "sandbox",
    providers: {
      flutterwave: {
        enabled: stored.providers?.flutterwave?.enabled ?? legacyEnabled === "flutterwave",
        methods: methodsFor("flutterwave", ["bank_transfer", "card", "ussd"]),
      },
      paymentpoint: {
        enabled: stored.providers?.paymentpoint?.enabled ?? legacyEnabled === "paymentpoint",
        methods: methodsFor("paymentpoint", ["bank_transfer"]),
      },
    },
    flutterwaveSecretKeySet: Boolean(flutterwaveSecretKeyEnc),
    flutterwaveWebhookSecretSet: Boolean(flutterwaveWebhookSecretEnc),
    paymentpointApiKeySet: Boolean(stored.paymentpointApiKeyEnc),
    paymentpointApiSecretSet: Boolean(stored.paymentpointApiSecretEnc),
    paymentpointBusinessIdSet: Boolean(stored.paymentpointBusinessIdEnc),
    paymentpointWebhookSecretSet: Boolean(stored.paymentpointWebhookSecretEnc),
    flutterwaveWebhookUrl: "",
    paymentpointWebhookUrl: "",
    serviceClients: normaliseServiceClients(serviceClients),
  };
}

export async function getPayProviderSettings(): Promise<PayProviderSettings> {
  const stored = await readStored();
  const webhookSecret = stored.paymentpointWebhookSecretEnc ?? stored.paymentpointApiSecretEnc;
  const flutterwaveWebhookSecret = stored.flutterwaveWebhookSecretEnc;
  const baseUrl = process.env.PAY_API_URL?.trim();
  let flutterwaveWebhookUrl = "";
  let paymentpointWebhookUrl = "";
  if (flutterwaveWebhookSecret) {
    if (!baseUrl) throw new Error("PAY_API_URL is not configured");
    const url = new URL("/api/webhooks/provider", baseUrl);
    url.searchParams.set("provider", "flutterwave");
    url.searchParams.set("token", decryptSecret(flutterwaveWebhookSecret));
    flutterwaveWebhookUrl = url.toString();
  }
  if (webhookSecret) {
    if (!baseUrl) throw new Error("PAY_API_URL is not configured");
    const url = new URL("/api/webhooks/provider", baseUrl);
    url.searchParams.set("provider", "paymentpoint");
    url.searchParams.set("token", decryptSecret(webhookSecret));
    paymentpointWebhookUrl = url.toString();
  }
  return { ...publicSettings(stored), flutterwaveWebhookUrl, paymentpointWebhookUrl };
}

export async function getPayProviderConfig(): Promise<Record<string, string>> {
  const {
    provider,
    flutterwaveSecretKeyEnc,
    flutterwaveWebhookSecretEnc,
    paymentpointApiKeyEnc,
    paymentpointApiSecretEnc,
    paymentpointBusinessIdEnc,
    paymentpointWebhookSecretEnc,
    providers,
  } = await readStored();
  const activePolicy = await getActivePolicy();
  const managedServiceClients = await getServiceClientsEnv();
  const policy = activePolicy.config;
  const settings = publicSettings({
    provider,
    providers,
    flutterwaveSecretKeyEnc,
    flutterwaveWebhookSecretEnc,
    paymentpointApiKeyEnc,
    paymentpointApiSecretEnc,
    paymentpointBusinessIdEnc,
    paymentpointWebhookSecretEnc,
  });
  return {
    PAY_PROVIDER: provider ?? "sandbox",
    PAY_ENABLED_PROVIDERS: Object.entries(settings.providers)
      .filter(([, value]) => value.enabled)
      .map(([id]) => id)
      .join(","),
    PAY_PROVIDER_METHODS: JSON.stringify(Object.fromEntries(
      Object.entries(settings.providers).map(([id, value]) => [id, value.methods]),
    )),
    PAY_ACCOUNTS_INTERNAL_SECRET: process.env.ACCOUNTS_INTERNAL_SECRET?.trim() ?? "",
    PAY_WALLET_API_URL: process.env.WALLET_API_URL?.trim() ?? "",
    PAY_WALLET_INTERNAL_SECRET: process.env.WALLET_INTERNAL_SECRET?.trim() ?? "",
    PAY_WALLET_APP_URL: process.env.WALLET_APP_URL?.trim() ?? "",
    PAY_FLUTTERWAVE_SECRET_KEY: flutterwaveSecretKeyEnc
      ? decryptSecret(flutterwaveSecretKeyEnc)
      : "",
    PAY_FLUTTERWAVE_WEBHOOK_SECRET: flutterwaveWebhookSecretEnc
      ? decryptSecret(flutterwaveWebhookSecretEnc)
      : "",
    PAY_PAYMENTPOINT_API_KEY: paymentpointApiKeyEnc ? decryptSecret(paymentpointApiKeyEnc) : "",
    PAY_PAYMENTPOINT_API_SECRET: paymentpointApiSecretEnc ? decryptSecret(paymentpointApiSecretEnc) : "",
    PAY_PAYMENTPOINT_BUSINESS_ID: paymentpointBusinessIdEnc ? decryptSecret(paymentpointBusinessIdEnc) : "",
    PAY_PAYMENTPOINT_WEBHOOK_SECRET: paymentpointWebhookSecretEnc
      ? decryptSecret(paymentpointWebhookSecretEnc)
      : paymentpointApiSecretEnc
        ? decryptSecret(paymentpointApiSecretEnc)
        : "",
    SERVICE_CLIENTS: managedServiceClients,
    PAY_POLICY: JSON.stringify({ version: activePolicy.version, ...policy }),
    PAY_CARD_FUNDING_BPS: String(policy.fees.cardFundingBps),
    PAY_PER_TRANSFER_KOBO: policy.limits.perTransferKobo,
    PAY_DAILY_DEBIT_KOBO: policy.limits.dailyDebitKobo,
    PAY_MAX_BALANCE_KOBO: policy.limits.maxBalanceKobo,
    PAY_CHECKOUT_MAX_AMOUNT_KOBO: policy.limits.maxCheckoutAmountKobo,
    PAY_CHECKOUT_SESSION_TTL_SECONDS: String(policy.checkout.sessionTtlSeconds),
    PAY_BANK_TRANSFER_GRACE_SECONDS: String(policy.checkout.attemptGraceSeconds),
    PAY_CARD_TOKENIZATION: policy.methods.card ? "true" : "false",
  };
}

export async function savePayProviderSettings(
  input: {
    provider: PayProvider;
    providers?: ProviderConfiguration;
    secretKey?: string;
    webhookSecret?: string;
    paymentpointApiKey?: string;
    paymentpointApiSecret?: string;
    paymentpointBusinessId?: string;
    paymentpointWebhookSecret?: string;
    clearSecretKey?: boolean;
    clearWebhookSecret?: boolean;
    clearPaymentpointApiKey?: boolean;
    clearPaymentpointApiSecret?: boolean;
    clearPaymentpointBusinessId?: boolean;
    clearPaymentpointWebhookSecret?: boolean;
    serviceClients?: string;
  },
  audit: { admin: SessionUser; request: Request; reason: string },
) {
  const secretKeyEnc = input.secretKey ? encryptSecret(input.secretKey) : null;
  const webhookSecretEnc = input.webhookSecret ? encryptSecret(input.webhookSecret) : null;
  const paymentpointApiKeyEnc = input.paymentpointApiKey ? encryptSecret(input.paymentpointApiKey) : null;
  const paymentpointApiSecretEnc = input.paymentpointApiSecret ? encryptSecret(input.paymentpointApiSecret) : null;
  const paymentpointBusinessIdEnc = input.paymentpointBusinessId ? encryptSecret(input.paymentpointBusinessId) : null;
  const paymentpointWebhookSecretEnc = input.paymentpointWebhookSecret
    ? encryptSecret(input.paymentpointWebhookSecret)
    : null;
  const serviceClients = input.serviceClients !== undefined ? validateServiceClientValue(input.serviceClients) : undefined;
  const value = JSON.stringify({
    provider: input.provider,
    ...(input.providers ? { providers: input.providers } : {}),
    ...(serviceClients ? { serviceClients } : {}),
  });
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("select pg_advisory_xact_lock(719402, 3)");
    const before = publicSettings(await readStored(client));
    await client.query(
      `insert into settings (key, value, updated_by, updated_at)
       values (
         'pay',
         $1::jsonb || CASE WHEN $2::text IS NULL THEN '{}'::jsonb
                           ELSE jsonb_build_object('flutterwaveSecretKeyEnc', $2::text) END ||
         CASE WHEN $3::text IS NULL THEN '{}'::jsonb
              ELSE jsonb_build_object('flutterwaveWebhookSecretEnc', $3::text) END ||
         CASE WHEN $7::text IS NULL THEN '{}'::jsonb
              ELSE jsonb_build_object('paymentpointApiKeyEnc', $7::text) END ||
         CASE WHEN $8::text IS NULL THEN '{}'::jsonb
              ELSE jsonb_build_object('paymentpointApiSecretEnc', $8::text) END ||
         CASE WHEN $9::text IS NULL THEN '{}'::jsonb
              ELSE jsonb_build_object('paymentpointBusinessIdEnc', $9::text) END ||
         CASE WHEN $10::text IS NULL THEN '{}'::jsonb
              ELSE jsonb_build_object('paymentpointWebhookSecretEnc', $10::text) END,
         $5,
         now()
       )
       on conflict (key) do update
         set value = $1::jsonb ||
             CASE
               WHEN $4::boolean THEN '{}'::jsonb
               WHEN $2::text IS NOT NULL
                 THEN jsonb_build_object('flutterwaveSecretKeyEnc', $2::text)
               WHEN settings.value ? 'flutterwaveSecretKeyEnc'
                 THEN jsonb_build_object(
                   'flutterwaveSecretKeyEnc',
                   settings.value->'flutterwaveSecretKeyEnc'
                 )
               ELSE '{}'::jsonb
             END ||
             CASE
               WHEN $6::boolean THEN '{}'::jsonb
               WHEN $3::text IS NOT NULL
                 THEN jsonb_build_object('flutterwaveWebhookSecretEnc', $3::text)
               WHEN settings.value ? 'flutterwaveWebhookSecretEnc'
                 THEN jsonb_build_object(
                   'flutterwaveWebhookSecretEnc',
                   settings.value->'flutterwaveWebhookSecretEnc'
                 )
               ELSE '{}'::jsonb
             END ||
             CASE
               WHEN $11::boolean THEN '{}'::jsonb
               WHEN $7::text IS NOT NULL THEN jsonb_build_object('paymentpointApiKeyEnc', $7::text)
               WHEN settings.value ? 'paymentpointApiKeyEnc'
                 THEN jsonb_build_object('paymentpointApiKeyEnc', settings.value->'paymentpointApiKeyEnc')
               ELSE '{}'::jsonb
             END ||
             CASE
               WHEN $12::boolean THEN '{}'::jsonb
               WHEN $8::text IS NOT NULL THEN jsonb_build_object('paymentpointApiSecretEnc', $8::text)
               WHEN settings.value ? 'paymentpointApiSecretEnc'
                 THEN jsonb_build_object('paymentpointApiSecretEnc', settings.value->'paymentpointApiSecretEnc')
               ELSE '{}'::jsonb
             END ||
             CASE
               WHEN $13::boolean THEN '{}'::jsonb
               WHEN $9::text IS NOT NULL THEN jsonb_build_object('paymentpointBusinessIdEnc', $9::text)
               WHEN settings.value ? 'paymentpointBusinessIdEnc'
                 THEN jsonb_build_object('paymentpointBusinessIdEnc', settings.value->'paymentpointBusinessIdEnc')
               ELSE '{}'::jsonb
             END ||
             CASE
               WHEN $14::boolean THEN '{}'::jsonb
               WHEN $10::text IS NOT NULL THEN jsonb_build_object('paymentpointWebhookSecretEnc', $10::text)
               WHEN settings.value ? 'paymentpointWebhookSecretEnc'
                 THEN jsonb_build_object('paymentpointWebhookSecretEnc', settings.value->'paymentpointWebhookSecretEnc')
               ELSE '{}'::jsonb
             END,
             updated_by = $5,
             updated_at = now()`,
      [
        value,
        secretKeyEnc,
        webhookSecretEnc,
        input.clearSecretKey === true,
        audit.admin.id,
        input.clearWebhookSecret === true,
        paymentpointApiKeyEnc,
        paymentpointApiSecretEnc,
        paymentpointBusinessIdEnc,
        paymentpointWebhookSecretEnc,
        input.clearPaymentpointApiKey === true,
        input.clearPaymentpointApiSecret === true,
        input.clearPaymentpointBusinessId === true,
        input.clearPaymentpointWebhookSecret === true,
      ],
    );
    const after = publicSettings(await readStored(client));
    await insertAdminAudit(client, {
      ...audit,
      action: "pay.provider_settings.updated",
      resource: "pay.provider_settings",
      before,
      after,
    });
    await client.query("COMMIT");
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      console.error("Could not roll back Pay provider settings:", rollbackError);
    }
    throw error;
  } finally {
    client.release();
  }
}
