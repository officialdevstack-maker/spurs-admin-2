"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  AppWindow,
  Calendar,
  KeyRound,
  Loader2,
  Monitor,
  ShieldCheck,
  ShieldOff,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";

import { UserBadges } from "@/components/user-badges";
import { useAuth } from "@/components/auth-provider";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getUser,
  reviewUserKyc,
  revokeUserSessions,
  suspendUser,
  unsuspendUser,
  verifyUserEmail,
  type UserDetail,
} from "@/lib/accounts-api";
import { formatDate, formatDateTime, formatRelative } from "@/lib/format";
import { hasPermission, type PermissionName } from "@/lib/permissions";

type Action = "verify" | "revoke" | "suspend" | "unsuspend";
type BusyAction = Action | "kyc-approve" | "kyc-reject";

const errorMessage = (cause: unknown) =>
  cause instanceof Error ? cause.message : "Something went wrong.";

const humanize = (event: string) => {
  const text = event.replace(/[_.\-]+/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm font-medium">{value ?? "—"}</dd>
    </div>
  );
}

function StatTile({
  label,
  value,
  icon: Icon,
  loading,
}: {
  label: string;
  value: React.ReactNode;
  icon: React.ComponentType<{ className?: string }>;
  loading: boolean;
}) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-center justify-between text-xs font-medium text-muted-foreground">
          {label}
          <Icon className="size-4" />
        </CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-6 w-20" />
        ) : (
          <p className="text-lg font-semibold capitalize">{value}</p>
        )}
      </CardContent>
    </Card>
  );
}

const CONFIRM_COPY: Record<
  "suspend" | "revoke",
  { title: string; description: (name: string) => string; button: string }
> = {
  suspend: {
    title: "Suspend this account?",
    description: (name) =>
      `${name} will be blocked from signing in until the account is restored.`,
    button: "Suspend account",
  },
  revoke: {
    title: "Revoke all sessions?",
    description: (name) => `${name} will be signed out of all devices and apps.`,
    button: "Revoke sessions",
  },
};

export default function UserDetailView() {
  const { id } = useParams<{ id: string }>();
  const { user: admin } = useAuth();
  const can = (permission: PermissionName) => hasPermission(admin?.permissions, permission);
  const [result, setResult] = React.useState<{ id: string; detail: UserDetail } | null>(null);
  const [failure, setFailure] = React.useState<{ id: string; message: string } | null>(null);
  const [reload, setReload] = React.useState(0);
  const [busy, setBusy] = React.useState<BusyAction | null>(null);
  const [confirm, setConfirm] = React.useState<"suspend" | "revoke" | null>(null);
  const [kycRejectionReason, setKycRejectionReason] = React.useState("");

  React.useEffect(() => {
    let active = true;
    getUser(id)
      .then((detail) => {
        if (active) {
          setResult({ id, detail });
          setFailure(null);
        }
      })
      .catch((cause: unknown) => {
        if (active) setFailure({ id, message: errorMessage(cause) });
      });
    return () => {
      active = false;
    };
  }, [id, reload]);

  const detail = result?.id === id ? result.detail : null;
  const error = failure?.id === id ? failure.message : null;
  const loading = !detail && !error;
  const user = detail?.user;
  const recentActivity = detail?.activity.slice(0, 8) ?? [];
  const connectedAppGroups = [
    { type: "first_party", label: "First-party apps" },
    { type: "third_party", label: "Third-party apps" },
  ] as const;

  async function run(action: Action) {
    if (!user) return;
    setBusy(action);
    try {
      if (action === "verify") await verifyUserEmail(user.id);
      if (action === "revoke") await revokeUserSessions(user.id);
      if (action === "suspend") await suspendUser(user.id);
      if (action === "unsuspend") await unsuspendUser(user.id);
      toast.success(
        {
          verify: "Email verified.",
          revoke: "All sessions revoked.",
          suspend: "Account suspended.",
          unsuspend: "Account restored.",
        }[action],
      );
      setConfirm(null);
      setReload((value) => value + 1);
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }

  async function reviewKyc(status: "verified" | "rejected") {
    if (!user || !detail?.kyc) return;
    const reason = kycRejectionReason.trim();
    if (status === "rejected" && !reason) {
      toast.error("Add a rejection reason.");
      return;
    }

    const action = status === "verified" ? "kyc-approve" : "kyc-reject";
    setBusy(action);
    try {
      await reviewUserKyc(user.id, status, status === "rejected" ? reason : undefined);
      toast.success(
        status === "verified"
          ? `Tier ${detail.kyc.submittedTier} verified.`
          : `Tier ${detail.kyc.submittedTier} rejected.`,
      );
      setKycRejectionReason("");
      setReload((value) => value + 1);
    } catch (cause) {
      toast.error(errorMessage(cause));
    } finally {
      setBusy(null);
    }
  }

  const initials = (user?.fullname ?? "?")
    .split(" ")
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="space-y-6">
      <Button
        variant="ghost"
        size="sm"
        nativeButton={false}
        render={<Link href="/accounts/list" />}
      >
        <ArrowLeft /> Back to accounts
      </Button>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <Card>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            {loading ? (
              <Skeleton className="size-16 rounded-full" />
            ) : (
              <Avatar className="size-16 text-lg">
                {user?.avatarUrl && <AvatarImage src={user.avatarUrl} alt={user.fullname} />}
                <AvatarFallback className="text-lg">{initials}</AvatarFallback>
              </Avatar>
            )}
            <div className="min-w-0 space-y-1.5">
              {loading ? (
                <>
                  <Skeleton className="h-6 w-48" />
                  <Skeleton className="h-4 w-56" />
                </>
              ) : user ? (
                <>
                  <h2 className="truncate text-2xl font-semibold tracking-tight">
                    {user.fullname}
                  </h2>
                  <p className="truncate text-sm text-muted-foreground">{user.email}</p>
                  <UserBadges user={user} />
                </>
              ) : (
                <h2 className="text-2xl font-semibold tracking-tight">Account #{id}</h2>
              )}
            </div>
          </div>

          {user && (
            <div className="flex flex-wrap gap-2">
              {!user.isVerified && can("accounts.verify") && (
                <Button
                  variant="outline"
                  disabled={busy !== null}
                  onClick={() => void run("verify")}
                >
                  {busy === "verify" ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
                  Verify email
                </Button>
              )}
              {can("accounts.revoke_sessions") && (
                <Button
                  variant="outline"
                  disabled={busy !== null}
                  onClick={() => setConfirm("revoke")}
                >
                  <KeyRound /> Revoke sessions
                </Button>
              )}
              {!user.isAdmin && can("accounts.suspend") &&
                (user.suspendedAt ? (
                  <Button disabled={busy !== null} onClick={() => void run("unsuspend")}>
                    {busy === "unsuspend" ? <Loader2 className="animate-spin" /> : <ShieldOff />}
                    Restore account
                  </Button>
                ) : (
                  <Button
                    variant="destructive"
                    disabled={busy !== null}
                    onClick={() => setConfirm("suspend")}
                  >
                    <ShieldOff /> Suspend account
                  </Button>
                ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Account type"
          value={user?.accountType}
          icon={UserRound}
          loading={loading}
        />
        <StatTile
          label="Member since"
          value={formatDate(user?.createdAt)}
          icon={Calendar}
          loading={loading}
        />
        <StatTile
          label="Active devices"
          value={detail?.devices.length ?? 0}
          icon={Monitor}
          loading={loading}
        />
        <StatTile
          label="Last activity"
          value={formatRelative(detail?.activity[0]?.createdAt)}
          icon={KeyRound}
          loading={loading}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="self-start lg:col-span-1">
          <CardHeader>
            <CardTitle>Profile</CardTitle>
            <CardDescription>Basic information for this account.</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-48 w-full" />
            ) : user ? (
              <dl className="grid gap-4">
                <Field label="ID" value={user.id} />
                <Field label="Full name" value={user.fullname} />
                <Field label="Email" value={user.email} />
                <Field label="Phone" value={user.phone} />
                <Field
                  label="Email verification"
                  value={user.isVerified ? "Verified" : "Not verified"}
                />
                <Field label="Created" value={formatDateTime(user.createdAt)} />
                <Field label="Last updated" value={formatDateTime(user.updatedAt)} />
                {user.suspendedAt && (
                  <Field label="Suspended at" value={formatDateTime(user.suspendedAt)} />
                )}
              </dl>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>KYC review</CardTitle>
              <CardDescription>
                Review the submitted identity details and supporting documents before deciding on this tier.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-24 w-full" />
              ) : detail?.kyc ? (
                <div className="space-y-4">
                  <dl className="grid gap-4 sm:grid-cols-2">
                    <Field label="Status" value={detail.kyc.status} />
                    <Field label="Verified level" value={`Tier ${detail.kyc.level} · ${detail.kyc.tier}`} />
                    <Field label="Submitted tier" value={`Tier ${detail.kyc.submittedTier}`} />
                    <Field label="BVN" value={detail.kyc.bvnMasked} />
                    <Field label="Full name" value={detail.kyc.fullName} />
                    <Field label="Date of birth" value={detail.kyc.dateOfBirth} />
                    <Field label="Phone" value={detail.kyc.phone} />
                    {detail.kyc.submittedTier >= 2 && (
                      <>
                        <Field label="ID type" value={detail.kyc.tier2IdType} />
                        <Field label="ID number" value={detail.kyc.tier2IdMasked} />
                      </>
                    )}
                    {detail.kyc.submittedTier >= 3 && (
                      <>
                        <Field label="Address" value={detail.kyc.address} />
                        <Field label="State" value={detail.kyc.state} />
                        <Field label="Address proof type" value={detail.kyc.addressProofType} />
                      </>
                    )}
                    <Field label="Submitted" value={formatDateTime(detail.kyc.submittedAt)} />
                    <Field label="Duplicate submissions" value={detail.kyc.duplicateCount} />
                    {detail.kyc.reviewedAt && (
                      <Field label="Reviewed" value={formatDateTime(detail.kyc.reviewedAt)} />
                    )}
                  </dl>
                  {detail.kyc.rejectionReason && (
                    <p className="text-sm text-destructive">
                      Rejection reason: {detail.kyc.rejectionReason}
                    </p>
                  )}
                  {can("accounts.verify") && detail.kyc.submittedTier > 1 && (
                    <div className="flex flex-wrap gap-4 border-t pt-4 text-sm">
                      {detail.kyc.documents.document && (
                        <a
                          href={`/api/accounts/users/${detail.user.id}/kyc/documents/document`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-primary underline underline-offset-4"
                        >
                          View ID document
                        </a>
                      )}
                      {detail.kyc.documents.selfie && (
                        <a
                          href={`/api/accounts/users/${detail.user.id}/kyc/documents/selfie`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-primary underline underline-offset-4"
                        >
                          View selfie
                        </a>
                      )}
                      {detail.kyc.documents.addressProof && (
                        <a
                          href={`/api/accounts/users/${detail.user.id}/kyc/documents/address-proof`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-primary underline underline-offset-4"
                        >
                          View proof of address
                        </a>
                      )}
                      {!detail.kyc.documents.document &&
                        !detail.kyc.documents.selfie &&
                        !detail.kyc.documents.addressProof && (
                          <span className="text-muted-foreground">No supporting documents were attached.</span>
                        )}
                    </div>
                  )}
                  {detail.kyc.status === "pending" && can("accounts.verify") && (
                    <div className="space-y-3 border-t pt-4">
                      <label className="block space-y-1 text-sm">
                        <span className="font-medium">Rejection reason</span>
                        <textarea
                          className="w-full rounded-md border bg-background px-3 py-2"
                          maxLength={500}
                          rows={2}
                          value={kycRejectionReason}
                          onChange={(event) => setKycRejectionReason(event.target.value)}
                          placeholder="Required only when rejecting"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={busy !== null}
                          onClick={() => void reviewKyc("verified")}
                        >
                          {busy === "kyc-approve" ? (
                            <Loader2 className="animate-spin" />
                          ) : (
                            <ShieldCheck />
                          )}
                          Approve KYC
                        </Button>
                        <Button
                          variant="destructive"
                          disabled={busy !== null}
                          onClick={() => void reviewKyc("rejected")}
                        >
                          {busy === "kyc-reject" ? (
                            <Loader2 className="animate-spin" />
                          ) : (
                            <ShieldOff />
                          )}
                          Reject KYC
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No BVN has been submitted.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Connected apps</CardTitle>
              <CardDescription>
                Apps this account has authorized, grouped by app ownership.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-24 w-full" />
              ) : detail?.connectedApps.length ? (
                <div className="space-y-6">
                  {connectedAppGroups.map((group) => {
                    const apps = detail.connectedApps.filter((app) => app.type === group.type);
                    return (
                      <section key={group.type} className="space-y-3">
                        <h3 className="text-sm font-medium">{group.label}</h3>
                        {apps.length ? (
                          <ul className="divide-y">
                            {apps.map((app) => (
                              <li key={app.id} className="flex items-start gap-3 py-3 first:pt-0">
                                <AppWindow className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                                <div className="min-w-0 flex-1 space-y-1">
                                  <p className="text-sm font-medium">{app.name}</p>
                                  {app.description && (
                                    <p className="text-xs text-muted-foreground">
                                      {app.description}
                                    </p>
                                  )}
                                  {app.permissions.length > 0 && (
                                    <p className="text-xs text-muted-foreground">
                                      Access: {app.permissions.join(" · ")}
                                    </p>
                                  )}
                                  <p className="text-xs text-muted-foreground">
                                    Connected {formatDateTime(app.connectedAt)}
                                    {" · "}
                                    Last used{" "}
                                    {app.lastUsedAt
                                      ? formatRelative(app.lastUsedAt)
                                      : "Not recorded"}
                                  </p>
                                </div>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-sm text-muted-foreground">
                            No {group.type === "first_party" ? "first-party" : "third-party"} apps connected.
                          </p>
                        )}
                      </section>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No connected apps.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Devices</CardTitle>
              <CardDescription>
                Active sessions and recent sign-in devices for this account.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-20 w-full" />
              ) : detail ? (
                <div className="space-y-6">
                  <section className="space-y-2">
                    <h3 className="text-sm font-medium">Active sessions</h3>
                    {detail.devices.length ? (
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[520px] text-left text-sm">
                          <thead className="text-xs text-muted-foreground">
                            <tr>
                              <th className="py-2 pr-4 font-medium">Device</th>
                              <th className="py-2 pr-4 font-medium">IP address</th>
                              <th className="py-2 pr-4 font-medium">Signed in</th>
                              <th className="py-2 font-medium">Last used</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y">
                            {detail.devices.map((device) => (
                              <tr key={device.id}>
                                <td className="py-2 pr-4">
                                  <span className="flex items-center gap-2">
                                    <Monitor className="size-4 text-muted-foreground" />
                                    {device.deviceName ?? "Unknown device"}
                                    {device.current && (
                                      <span className="rounded-full bg-accent px-2 py-0.5 text-xs text-accent-foreground">
                                        Current
                                      </span>
                                    )}
                                  </span>
                                </td>
                                <td className="py-2 pr-4 text-muted-foreground">
                                  {device.ipAddress ?? "—"}
                                </td>
                                <td className="py-2 pr-4 text-muted-foreground">
                                  {formatDateTime(device.signedInAt)}
                                </td>
                                <td
                                  className="py-2 text-muted-foreground"
                                  title={formatDateTime(device.lastUsedAt)}
                                >
                                  {formatRelative(device.lastUsedAt)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">No active sessions.</p>
                    )}
                  </section>

                  <section className="space-y-2">
                    <h3 className="text-sm font-medium">Recent sign-ins</h3>
                    {detail?.recentLogins?.length ? (
                      <ul className="divide-y">
                        {detail.recentLogins.map((login) => (
                          <li
                            key={login.id}
                            className="flex flex-wrap items-start justify-between gap-2 py-2 first:pt-0"
                          >
                            <div>
                              <p className="text-sm font-medium">
                                {login.deviceName ?? "Unknown device"}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {login.ipAddress ?? "IP not recorded"}
                              </p>
                            </div>
                            <span
                              className="text-xs text-muted-foreground"
                              title={formatDateTime(login.createdAt)}
                            >
                              {formatRelative(login.createdAt)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        No recent sign-ins recorded.
                      </p>
                    )}
                  </section>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Account details unavailable.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recent activity</CardTitle>
              <CardDescription>Latest events recorded for this account.</CardDescription>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-20 w-full" />
              ) : recentActivity.length ? (
                <ol className="relative space-y-4 border-l pl-5">
                  {recentActivity.map((item) => (
                    <li key={item.id} className="relative">
                      <span className="absolute -left-[25px] top-1.5 size-2 rounded-full bg-primary" />
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{humanize(item.event)}</p>
                          <p className="text-xs text-muted-foreground">
                            {[item.deviceName, item.ipAddress].filter(Boolean).join(" · ") || "—"}
                          </p>
                        </div>
                        <span
                          className="text-xs text-muted-foreground"
                          title={formatDateTime(item.createdAt)}
                        >
                          {formatRelative(item.createdAt)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">No recent activity.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent>
          {confirm && user && (
            <>
              <DialogHeader>
                <DialogTitle>{CONFIRM_COPY[confirm].title}</DialogTitle>
                <DialogDescription>
                  {CONFIRM_COPY[confirm].description(user.fullname)}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  variant="outline"
                  disabled={busy !== null}
                  onClick={() => setConfirm(null)}
                >
                  Cancel
                </Button>
                <Button
                  variant={confirm === "suspend" ? "destructive" : "default"}
                  disabled={busy !== null}
                  onClick={() => void run(confirm)}
                >
                  {busy === confirm && <Loader2 className="animate-spin" />}
                  {CONFIRM_COPY[confirm].button}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
