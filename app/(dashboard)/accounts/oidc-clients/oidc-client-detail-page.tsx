"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Pencil } from "lucide-react";

import { useAuth } from "@/components/auth-provider";
import { Button } from "@/components/ui/button";
import { getAccountsOidcClient, type AccountsOidcClient } from "@/lib/admin-api";
import { hasPermission } from "@/lib/permissions";

const msg = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong.";

export default function OidcClientDetailPage({ clientId }: { clientId: string }) {
  const { user } = useAuth();
  const canWrite = hasPermission(user?.permissions ?? [], "accounts.oidc_clients.manage");
  const [client, setClient] = React.useState<AccountsOidcClient | null>(null);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let active = true;
    getAccountsOidcClient(clientId)
      .then((result) => {
        if (active) setClient(result);
      })
      .catch((cause: unknown) => {
        if (active) setError(msg(cause));
      });
    return () => {
      active = false;
    };
  }, [clientId]);

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/accounts/oidc-clients" />}>
        <ArrowLeft />
        Back to OIDC clients
      </Button>

      {error ? (
        <p role="alert" className="rounded-xl border p-4 text-sm text-destructive">{error}</p>
      ) : !client ? (
        <p className="text-sm text-muted-foreground">Loading OIDC client...</p>
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-2xl font-semibold tracking-tight">{client.name}</h2>
              <p className="break-all font-mono text-sm text-muted-foreground">{client.clientId}</p>
            </div>
            {canWrite && (
              <Button
                variant="outline"
                nativeButton={false}
                render={
                  <Link href={`/accounts/oidc-clients/${encodeURIComponent(client.clientId)}/edit`} />
                }
              >
                <Pencil className="size-4" />
                Edit client
              </Button>
            )}
          </div>

          <section className="rounded-xl border p-5">
            <h3 className="mb-4 font-semibold">Client details</h3>
            <dl className="grid gap-x-6 gap-y-5 text-sm sm:grid-cols-2">
              <Detail label="Status" value={client.isActive ? "Active" : "Deactivated"} />
              <Detail label="Client type" value={client.type === "first_party" ? "First party" : "Third party"} />
              <Detail label="Grant type" value={client.clientCredentialsEnabled ? "Client credentials" : "Authorization code"} />
              <Detail label="Client authentication" value={client.isConfidential ? "Confidential" : "Public"} />
              <Detail label="Scopes" values={client.allowedScopes} />
              <Detail label="Created" value={new Date(client.createdAt).toLocaleString()} />
              <Detail label="Last used" value={client.lastUsedAt ? new Date(client.lastUsedAt).toLocaleString() : "Never"} />
              <Detail label="Redirect URIs" values={client.redirectUris} />
              <Detail label="Post-logout redirect URIs" values={client.postLogoutRedirectUris} />
              <Detail label="Back-channel logout URI" value={client.backchannelLogoutUri ?? "None"} />
              <Detail label="Updated" value={new Date(client.updatedAt).toLocaleString()} />
            </dl>
          </section>
        </>
      )}
    </div>
  );
}

function Detail({
  label,
  value,
  values,
}: {
  label: string;
  value?: string;
  values?: string[];
}) {
  const displayValues = values?.length ? values : [value ?? "None"];
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 space-y-1 break-all font-medium">
        {displayValues.map((item, index) => <div key={`${index}-${item}`}>{item}</div>)}
      </dd>
    </div>
  );
}
