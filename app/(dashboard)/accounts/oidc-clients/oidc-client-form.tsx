"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Copy, KeyRound, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createAccountsOidcClient,
  getAccountsOidcClient,
  updateAccountsOidcClient,
  type AccountsOidcClient,
  type OidcClientCredentials,
} from "@/lib/admin-api";

const msg = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong.";
const splitList = (value: string) =>
  value.split(",").map((item) => item.trim()).filter(Boolean);
const listPath = "/accounts/oidc-clients";
// Keep in sync with backend oidc.serviceScopes; selections are intentionally empty by default.
const serviceScopes = ["users:read", "users:introspect", "pay:checkout", "pay:service"] as const;
const serviceScopeSet: ReadonlySet<string> = new Set(serviceScopes);
const authorizationScopes = ["openid", "profile", "email", "offline_access", "phone"] as const;
const authorizationScopeSet: ReadonlySet<string> = new Set(authorizationScopes);

export function OidcClientCreatePage() {
  const [name, setName] = React.useState("");
  const [grant, setGrant] = React.useState<"authorization_code" | "client_credentials">(
    "authorization_code",
  );
  const [redirectUris, setRedirectUris] = React.useState("");
  const [postLogoutRedirectUris, setPostLogoutRedirectUris] = React.useState("");
  const [backchannelLogoutUri, setBackchannelLogoutUri] = React.useState("");
  const [selectedServiceScopes, setSelectedServiceScopes] = React.useState<string[]>([]);
  const [selectedScopes, setSelectedScopes] = React.useState<string[]>([
    ...authorizationScopes,
  ]);
  const [clientCredentialScopes, setClientCredentialScopes] = React.useState("");
  const [firstParty, setFirstParty] = React.useState(false);
  const [publicClient, setPublicClient] = React.useState(false);
  const [service, setService] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [created, setCreated] = React.useState<OidcClientCredentials | null>(null);
  const [copied, setCopied] = React.useState<"clientId" | "clientSecret" | null>(null);

  const isClientCredentials = grant === "client_credentials" || service;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (service && !selectedServiceScopes.length) {
      toast.error("Select at least one service scope.");
      return;
    }
    const reason = window.prompt("Reason for registering this OIDC client:")?.trim();
    if (!reason) return;

    setBusy(true);
    setCreated(null);
    try {
      const client = await createAccountsOidcClient({
        name: name.trim(),
        redirectUris: isClientCredentials ? [] : splitList(redirectUris),
        postLogoutRedirectUris: isClientCredentials ? [] : splitList(postLogoutRedirectUris),
        ...(!isClientCredentials &&
          backchannelLogoutUri.trim() && { backchannelLogoutUri: backchannelLogoutUri.trim() }),
        scopes: service
          ? selectedServiceScopes
          : isClientCredentials
            ? splitList(clientCredentialScopes)
            : selectedScopes,
        firstParty,
        public: !isClientCredentials && publicClient,
        clientCredentials: !service && grant === "client_credentials",
        service,
        reason,
      });
      setCreated(client);
      setName("");
      setGrant("authorization_code");
      setRedirectUris("");
      setPostLogoutRedirectUris("");
      setBackchannelLogoutUri("");
      setSelectedServiceScopes([]);
      setSelectedScopes([...authorizationScopes]);
      setClientCredentialScopes("");
      setFirstParty(false);
      setPublicClient(false);
      setService(false);
      toast.success("OIDC client registered. Copy its credentials now.");
    } catch (error) {
      toast.error(msg(error));
    } finally {
      setBusy(false);
    }
  }

  async function copy(value: string, field: "clientId" | "clientSecret") {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(field);
      window.setTimeout(() => setCopied(null), 1500);
    } catch {
      toast.error("Could not copy to clipboard.");
    }
  }

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={listPath} />}>
        <ArrowLeft />
        Back to OIDC clients
      </Button>
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Register OIDC client</h2>
        <p className="text-sm text-muted-foreground">
          Register an application with the Accounts identity provider. Client secrets are shown only once.
        </p>
      </div>

      <form onSubmit={submit} className="max-w-3xl space-y-5 rounded-xl border p-5">
        <div className="space-y-1.5">
          <Label htmlFor="oidc-name">App name</Label>
          <Input
            id="oidc-name"
            maxLength={120}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>

        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={service}
            onChange={(event) => {
              const enabled = event.target.checked;
              setService(enabled);
              if (enabled) {
                setGrant("client_credentials");
                setPublicClient(false);
                setRedirectUris("");
                setPostLogoutRedirectUris("");
                setBackchannelLogoutUri("");
              }
            }}
            className="mt-1"
          />
          <span>
            <span className="font-medium">Backend-to-backend service (no user sign-in)</span>
            <span className="block text-muted-foreground">
              Uses the client-credentials grant for one server to call another. Requires a confidential
              client secret; do not use for browser or mobile apps. Select only the service permissions
              this server needs.
            </span>
          </span>
        </label>

        {!service && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="oidc-grant">Grant type</Label>
              <select
                id="oidc-grant"
                value={grant}
                onChange={(event) => {
                  const value = event.target.value as "authorization_code" | "client_credentials";
                  setGrant(value);
                  if (value === "client_credentials") {
                    setPublicClient(false);
                    setRedirectUris("");
                    setPostLogoutRedirectUris("");
                    setBackchannelLogoutUri("");
                  }
                }}
                className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm"
              >
                <option value="authorization_code">Authorization code</option>
                <option value="client_credentials">Client credentials</option>
              </select>
            </div>
            <div className="flex flex-col justify-end gap-2">
              {!isClientCredentials && (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={publicClient}
                    onChange={(event) => setPublicClient(event.target.checked)}
                  />
                  Public client (no secret)
                </label>
              )}
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={firstParty}
                  onChange={(event) => setFirstParty(event.target.checked)}
                />
                First-party app (skip consent)
              </label>
            </div>
          </div>
        )}

        {service ? (
          <ServiceScopeSelector
            scopes={selectedServiceScopes}
            onChange={setSelectedServiceScopes}
          />
        ) : isClientCredentials ? (
          <Field
            label="Scopes (comma-separated)"
            value={clientCredentialScopes}
            onChange={setClientCredentialScopes}
            placeholder="For example: reports:read"
            required
          />
        ) : (
          <>
            <Field
              label="Redirect URIs (comma-separated)"
              value={redirectUris}
              onChange={setRedirectUris}
              placeholder="https://app.example/callback"
              required
            />
            <Field
              label="Post-logout redirect URIs (comma-separated)"
              value={postLogoutRedirectUris}
              onChange={setPostLogoutRedirectUris}
              placeholder="https://app.example/signed-out"
              required
            />
            <Field
              label="Back-channel logout URI"
              value={backchannelLogoutUri}
              onChange={setBackchannelLogoutUri}
              placeholder="https://app.example/logout/backchannel"
            />
            <ScopeSelector scopes={selectedScopes} onChange={setSelectedScopes} />
          </>
        )}

        <p className="text-xs text-muted-foreground">
          Redirect and logout URIs must use HTTPS. HTTP is allowed only for localhost development.
          Authorization-code clients use the selected standard scopes. Service and client-credentials
          clients must specify their scopes explicitly.
        </p>
        <Button type="submit" disabled={busy || !name.trim()}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          Register OIDC client
        </Button>
      </form>

      {created && (
        <section
          className="max-w-3xl space-y-4 rounded-xl border border-primary/40 bg-primary/5 p-5"
          aria-live="polite"
        >
          <div className="flex items-center gap-2 font-semibold">
            <KeyRound className="size-4" />
            Client registered
          </div>
          <p className="text-sm text-muted-foreground">
            Save these credentials now. The secret cannot be retrieved later.
          </p>
          <Credential
            label="Client ID"
            value={created.clientId}
            copied={copied === "clientId"}
            onCopy={() => void copy(created.clientId, "clientId")}
          />
          {created.clientSecret ? (
            <Credential
              label="Client secret"
              value={created.clientSecret}
              copied={copied === "clientSecret"}
              onCopy={() => void copy(created.clientSecret ?? "", "clientSecret")}
            />
          ) : (
            <p className="text-sm">Public client: no client secret was issued.</p>
          )}
          <p className="text-xs text-muted-foreground">Scopes: {created.scopes.join(", ")}</p>
          <Button variant="outline" nativeButton={false} render={<Link href={listPath} />}>
            Return to OIDC clients
          </Button>
        </section>
      )}
    </div>
  );
}

export function OidcClientEditPage({ clientId }: { clientId: string }) {
  const router = useRouter();
  const [loadState, setLoadState] = React.useState<{
    clientId: string;
    client?: AccountsOidcClient;
    error?: string;
  } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [name, setName] = React.useState("");
  const [redirectUris, setRedirectUris] = React.useState<string[]>([]);
  const [postLogoutRedirectUris, setPostLogoutRedirectUris] = React.useState<string[]>([]);
  const [backchannelLogoutUri, setBackchannelLogoutUri] = React.useState("");
  const [selectedScopes, setSelectedScopes] = React.useState<string[]>([]);
  const [selectedServiceScopes, setSelectedServiceScopes] = React.useState<string[]>([]);
  const [preservedScopes, setPreservedScopes] = React.useState<string[]>([]);
  const [clientCredentialScopes, setClientCredentialScopes] = React.useState("");
  const [firstParty, setFirstParty] = React.useState(false);
  const [active, setActive] = React.useState(true);
  const loaded = loadState?.clientId === clientId ? loadState : null;
  const client = loaded?.client ?? null;
  const loadError = loaded?.error ?? "";
  const isServiceClient =
    client?.clientCredentialsEnabled === true &&
    client.allowedScopes.every((scope) => serviceScopeSet.has(scope));

  React.useEffect(() => {
    let current = true;
    getAccountsOidcClient(clientId)
      .then((loaded) => {
        if (!current) return;
        setLoadState({ clientId, client: loaded });
        setName(loaded.name);
        setRedirectUris(loaded.redirectUris);
        setPostLogoutRedirectUris(loaded.postLogoutRedirectUris);
        setBackchannelLogoutUri(loaded.backchannelLogoutUri ?? "");
        setSelectedServiceScopes(
          loaded.allowedScopes.filter((scope) => serviceScopeSet.has(scope)),
        );
        setSelectedScopes(
          authorizationScopes.filter(
            (scope) => scope === "openid" || loaded.allowedScopes.includes(scope),
          ),
        );
        setPreservedScopes(
          loaded.allowedScopes.filter((scope) => !authorizationScopeSet.has(scope)),
        );
        setClientCredentialScopes(loaded.allowedScopes.join(", "));
        setFirstParty(loaded.type === "first_party");
        setActive(loaded.isActive);
      })
      .catch((error: unknown) => {
        if (current) setLoadState({ clientId, error: msg(error) });
      });
    return () => {
      current = false;
    };
  }, [clientId]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client) return;
    const reason = window.prompt(`Reason for updating ${client.name}:`)?.trim();
    if (!reason) return;

    setBusy(true);
    try {
      await updateAccountsOidcClient(client.clientId, {
        name: name.trim(),
        redirectUris: client.clientCredentialsEnabled ? [] : redirectUris.map((uri) => uri.trim()).filter(Boolean),
        postLogoutRedirectUris: client.clientCredentialsEnabled
          ? []
          : postLogoutRedirectUris.map((uri) => uri.trim()).filter(Boolean),
        backchannelLogoutUri: backchannelLogoutUri.trim() || null,
        scopes: isServiceClient
          ? selectedServiceScopes
          : client.clientCredentialsEnabled
          ? splitList(clientCredentialScopes)
          : [...selectedScopes, ...preservedScopes],
        firstParty,
        isActive: active,
        reason,
      });
      toast.success("OIDC client updated.");
      router.push(listPath);
    } catch (error) {
      toast.error(msg(error));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" nativeButton={false} render={<Link href={listPath} />}>
        <ArrowLeft />
        Back to OIDC clients
      </Button>
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Edit OIDC client</h2>
        <p className="text-sm text-muted-foreground">
          Update the registered application settings.
        </p>
      </div>

      {loadError ? (
        <p role="alert" className="max-w-3xl rounded-xl border p-4 text-sm text-destructive">
          {loadError}
        </p>
      ) : !client ? (
        <p className="text-sm text-muted-foreground">Loading OIDC client...</p>
      ) : (
        <form onSubmit={submit} className="max-w-3xl space-y-5 rounded-xl border p-5">
          <p className="break-all text-xs text-muted-foreground">Client ID: {client.clientId}</p>
          <Field label="App name" value={name} onChange={setName} required />
          {!client.clientCredentialsEnabled && (
            <>
              <UriListField
                label="Redirect URIs"
                value={redirectUris}
                onChange={setRedirectUris}
                placeholder="https://app.example/callback"
                required
              />
              <UriListField
                label="Post-logout redirect URIs"
                value={postLogoutRedirectUris}
                onChange={setPostLogoutRedirectUris}
                placeholder="https://app.example/signed-out"
                required
              />
            </>
          )}
          <Field
            label="Back-channel logout URI"
            value={backchannelLogoutUri}
            onChange={setBackchannelLogoutUri}
          />
          {isServiceClient ? (
            <ServiceScopeSelector
              scopes={selectedServiceScopes}
              onChange={setSelectedServiceScopes}
            />
          ) : client.clientCredentialsEnabled ? (
            <Field
              label="Scopes (comma-separated)"
              value={clientCredentialScopes}
              onChange={setClientCredentialScopes}
            />
          ) : (
            <>
              <ScopeSelector scopes={selectedScopes} onChange={setSelectedScopes} />
              {preservedScopes.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Other existing scopes are retained: {preservedScopes.join(", ")}.
                </p>
              )}
            </>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={firstParty}
              onChange={(event) => setFirstParty(event.target.checked)}
            />
            First-party app (skip consent)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
            />
            Active
          </label>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy || !name.trim()}>
              {busy && <Loader2 className="size-4 animate-spin" />}
              Save changes
            </Button>
            <Button
              type="button"
              variant="outline"
              nativeButton={false}
              render={<Link href={listPath} />}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

function ScopeSelector({
  scopes,
  onChange,
}: {
  scopes: readonly string[];
  onChange: (scopes: string[]) => void;
}) {
  const id = React.useId();

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Scopes</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {authorizationScopes.map((scope) => (
          <label key={scope} htmlFor={`${id}-${scope}`} className="flex items-start gap-2 text-sm">
            <input
              id={`${id}-${scope}`}
              type="checkbox"
              className="mt-0.5"
              checked={scopes.includes(scope)}
              disabled={scope === "openid"}
              onChange={() => {
                if (scope === "openid") return;
                onChange(
                  scopes.includes(scope)
                    ? scopes.filter((selected) => selected !== scope)
                    : [...scopes, scope],
                );
              }}
            />
            <span>
              {scope}
              {scope === "openid" && (
                <span className="text-muted-foreground"> (required)</span>
              )}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ServiceScopeSelector({
  scopes,
  onChange,
}: {
  scopes: readonly string[];
  onChange: (scopes: string[]) => void;
}) {
  const id = React.useId();

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">Service scopes (select at least one)</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {serviceScopes.map((scope) => (
          <label key={scope} htmlFor={`${id}-${scope}`} className="flex items-start gap-2 text-sm">
            <input
              id={`${id}-${scope}`}
              type="checkbox"
              className="mt-0.5"
              checked={scopes.includes(scope)}
              onChange={() => {
                onChange(
                  scopes.includes(scope)
                    ? scopes.filter((selected) => selected !== scope)
                    : [...scopes, scope],
                );
              }}
            />
            <span>{scope}</span>
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        No permissions are selected by default. Select only what this service needs.
        Use users:read for Pay-2 account-status checks and pay:service for Wallet-to-Pay-2
        API calls. Keep these as separate service clients; do not add service scopes to a
        user sign-in client.
      </p>
    </fieldset>
  );
}

function UriListField({
  label,
  value,
  onChange,
  placeholder,
  required = false,
}: {
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
  placeholder: string;
  required?: boolean;
}) {
  const id = React.useId();
  const uris = value.length ? value : [""];

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">
        {label}
        {required && <span className="text-muted-foreground"> (required)</span>}
      </legend>
      {uris.map((uri, index) => (
        <div key={`${id}-${index}`} className="flex items-center gap-2">
          <Input
            id={`${id}-${index}`}
            value={uri}
            onChange={(event) => {
              const next = [...value];
              next[index] = event.target.value;
              onChange(next);
            }}
            placeholder={placeholder}
            required={required && index === 0}
          />
          {uris.length > 1 && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={`Remove ${label} ${index + 1}`}
              onClick={() => onChange(value.filter((_, itemIndex) => itemIndex !== index))}
            >
              ×
            </Button>
          )}
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onChange([...value, ""])}
      >
        Add URI
      </Button>
    </fieldset>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
}) {
  const id = React.useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {required && <span className="text-muted-foreground"> (required)</span>}
      </Label>
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        required={required}
      />
    </div>
  );
}

function Credential({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input readOnly value={value} />
        <Button type="button" variant="outline" aria-label={`Copy ${label}`} onClick={onCopy}>
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        </Button>
      </div>
    </div>
  );
}
