"use client";

import * as React from "react";
import Link from "next/link";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";
import { getPayStats, listPayCheckouts, type PayCheckout, type PayStats } from "@/lib/pay-api";

const checkoutStatuses = [
  { key: "open", label: "Open", color: "bg-sky-500", pill: "bg-sky-500/10 text-sky-700 dark:text-sky-300" },
  { key: "paid", label: "Paid", color: "bg-emerald-500", pill: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  { key: "cancelled", label: "Cancelled", color: "bg-rose-500", pill: "bg-rose-500/10 text-rose-700 dark:text-rose-300" },
  { key: "expired", label: "Expired", color: "bg-muted-foreground", pill: "bg-muted text-muted-foreground" },
] as const;

const overviewLinks = [
  { href: "/pay/checkouts", title: "Checkouts", description: "Search and review payment sessions." },
  { href: "/pay/merchants", title: "Merchants", description: "Manage merchant access and onboarding." },
  { href: "/pay/providers", title: "Payment providers", description: "Configure provider credentials." },
  { href: "/settings?tab=payment-methods", title: "Payment methods", description: "Choose methods available to Wallet." },
  { href: "/pay/webhooks", title: "Webhooks", description: "Review incoming provider events." },
  { href: "/pay/suspense", title: "Suspense", description: "Inspect unmatched ledger activity." },
];

function formatAmount(amount: string, currency: string) {
  if (currency !== "NGN" || !/^\d+$/.test(amount)) return `${amount} ${currency}`;
  const whole = amount.slice(0, -2) || "0";
  const kobo = amount.slice(-2).padStart(2, "0");
  return `₦${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${kobo}`;
}

function StatCard({ label, value, detail }: { label: string; value: number | null; detail: string }) {
  return (
    <Card>
      <CardHeader className="gap-2">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-3xl tabular-nums">{value === null ? "—" : value.toLocaleString()}</CardTitle>
      </CardHeader>
      <CardContent className="text-xs text-muted-foreground">{detail}</CardContent>
    </Card>
  );
}

function CheckoutStatus({ status }: { status: PayCheckout["status"] }) {
  const style = checkoutStatuses.find((item) => item.key === status);
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium capitalize ${style?.pill ?? "bg-muted text-muted-foreground"}`}>
      {status}
    </span>
  );
}

export default function PayOverview() {
  const [stats, setStats] = React.useState<PayStats | null>(null);
  const [statsError, setStatsError] = React.useState<string | null>(null);
  const [recent, setRecent] = React.useState<PayCheckout[] | null>(null);
  const [recentError, setRecentError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    getPayStats()
      .then((response) => {
        if (active) setStats(response);
      })
      .catch((cause: unknown) => {
        if (active) setStatsError(cause instanceof Error ? cause.message : "Pay summary could not be loaded.");
      });
    listPayCheckouts({ limit: 5 })
      .then((response) => {
        if (active) setRecent(response.data);
      })
      .catch((cause: unknown) => {
        if (active) setRecentError(cause instanceof Error ? cause.message : "Recent checkouts could not be loaded.");
      });
    return () => {
      active = false;
    };
  }, []);

  const totalCheckouts = stats
    ? Object.values(stats.checkouts).reduce((total, count) => total + count, 0)
    : 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 rounded-2xl bg-primary p-6 text-primary-foreground sm:flex-row sm:items-end sm:justify-between sm:p-8">
        <div className="max-w-2xl space-y-2">
          <p className="text-sm font-medium opacity-80">Payment operations</p>
          <h1 className="text-3xl font-semibold tracking-tight">Spurs Pay overview</h1>
          <p className="text-sm opacity-80">
            Monitor checkout activity, merchants, and the services that keep payments moving.
          </p>
        </div>
        <Link
          href="/pay/checkouts"
          className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-background px-4 text-sm font-medium text-foreground hover:bg-background/90"
        >
          View checkouts <span className="ml-2" aria-hidden="true">-&gt;</span>
        </Link>
      </header>

      {statsError ? (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          Pay summary failed to load: {statsError}
        </p>
      ) : null}

      <section aria-label="Pay statistics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard label="Users" value={stats?.users ?? null} detail="Accounts registered with Pay" />
        <StatCard label="Merchants" value={stats?.merchants ?? null} detail="Merchants registered with Pay" />
        {checkoutStatuses.map((status) => (
          <StatCard
            key={status.key}
            label={`${status.label} checkouts`}
            value={stats?.checkouts[status.key] ?? null}
            detail={status.key === "paid" ? "Successfully completed sessions" : `${status.label} payment sessions`}
          />
        ))}
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Checkout activity</CardTitle>
              <CardDescription>Current totals grouped by checkout status.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex h-3 overflow-hidden rounded-full bg-muted" aria-label={`${totalCheckouts.toLocaleString()} total checkouts`}>
                {checkoutStatuses.map((status) => {
                  const count = stats?.checkouts[status.key] ?? 0;
                  const width = totalCheckouts > 0 ? (count / totalCheckouts) * 100 : 0;
                  return (
                    <span
                      key={status.key}
                      className={`${status.color} transition-[width]`}
                      style={{ width: `${width}%` }}
                      title={`${status.label}: ${count.toLocaleString()}`}
                    />
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {checkoutStatuses.map((status) => (
                  <div key={status.key} className="flex items-center gap-2 text-sm">
                    <span className={`size-2.5 rounded-full ${status.color}`} aria-hidden="true" />
                    <span className="text-muted-foreground">{status.label}</span>
                    <span className="ml-auto font-medium tabular-nums">
                      {stats ? stats.checkouts[status.key].toLocaleString() : "—"}
                    </span>
                  </div>
                ))}
              </div>
              <p className="border-t pt-4 text-sm text-muted-foreground">
                {stats
                  ? `${totalCheckouts.toLocaleString()} checkouts total`
                  : statsError
                    ? "Checkout totals unavailable."
                    : "Loading checkout totals..."}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <div className="space-y-1">
                <CardTitle>Recent checkouts</CardTitle>
                <CardDescription>The latest payment sessions across merchants.</CardDescription>
              </div>
              <Link href="/pay/checkouts" className="text-sm font-medium text-primary hover:underline">
                View all
              </Link>
            </CardHeader>
            <CardContent>
              {recentError ? (
                <p role="alert" className="py-4 text-sm text-destructive">
                  Recent checkouts failed to load: {recentError}
                </p>
              ) : recent === null ? (
                <p className="py-4 text-sm text-muted-foreground">Loading recent checkouts...</p>
              ) : recent.length === 0 ? (
                <p className="py-4 text-sm text-muted-foreground">No checkouts to show yet.</p>
              ) : (
                <ul className="divide-y">
                  {recent.map((checkout) => (
                    <li key={checkout.reference} className="flex flex-col gap-2 py-4 first:pt-1 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/pay/checkouts/${encodeURIComponent(checkout.reference)}`}
                          className="truncate text-sm font-medium text-primary hover:underline"
                        >
                          {checkout.merchantName}
                        </Link>
                        <p className="truncate text-xs text-muted-foreground">
                          {checkout.reference} · {formatDateTime(checkout.createdAt)}
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <span className="text-sm font-medium tabular-nums">
                          {formatAmount(checkout.amount, checkout.currency)}
                        </span>
                        <CheckoutStatus status={checkout.status} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <aside aria-label="Pay management" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Manage Pay</CardTitle>
              <CardDescription>Shortcuts to common payment operations.</CardDescription>
            </CardHeader>
            <CardContent className="divide-y">
              {overviewLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{item.title}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">{item.description}</span>
                  </span>
                  <span className="text-muted-foreground" aria-hidden="true">-&gt;</span>
                </Link>
              ))}
            </CardContent>
          </Card>
          <Card className="bg-muted/40">
            <CardHeader>
              <CardTitle className="text-base">Need a closer look?</CardTitle>
              <CardDescription>
                Open a checkout to inspect its payment attempts, timeline, and ledger transaction.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link href="/pay/checkouts" className="text-sm font-medium text-primary hover:underline">
                Explore checkout records <span aria-hidden="true">-&gt;</span>
              </Link>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
