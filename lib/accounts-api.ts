import { api, type Meta } from "@/lib/api";

export type AccountType = "user" | "business" | "developer";

export type ApiUser = {
  id: number;
  fullname: string;
  email: string;
  phone: string | null;
  avatar: string | null;
  avatarUrl: string | null;
  isVerified: boolean;
  isAdmin: boolean;
  suspendedAt: string | null;
  accountType: AccountType;
  createdAt: string;
  updatedAt: string;
};

export type UserListResponse = {
  message: string;
  data: ApiUser[];
  meta?: Meta;
};

export type UserStats = {
  totalUsers: number;
  activeUsers: number;
  suspendedUsers: number;
  windowDays: number;
};

export type ChartPoint = { date: string; activeUsers: number };

export type ActiveUsersChartData = { windowDays: number; points: ChartPoint[] };

export type UserDevice = {
  id: number;
  deviceName: string | null;
  ipAddress: string | null;
  lastUsedAt: string | null;
  signedInAt: string | null;
  expiresAt: string | null;
  current: boolean;
};

export type UserActivity = {
  id: number;
  event: string;
  ipAddress: string | null;
  deviceName: string | null;
  meta: Record<string, unknown> | null;
  createdAt: string;
};

export type ConnectedApp = {
  id: number;
  name: string;
  description: string | null;
  logoUri: string | null;
  type: "first_party" | "third_party";
  permissions: string[];
  connectedAt: string;
  lastUsedAt: string | null;
};

export type ActivityEntry = UserActivity & {
  user: { id: number; fullname: string; email: string };
};

export type UserKyc = {
  level: number;
  tier: string;
  status: "pending" | "verified" | "rejected";
  submittedTier: 1 | 2 | 3;
  bvnMasked: string;
  fullName: string;
  dateOfBirth: string;
  phone: string;
  tier2IdType: string | null;
  tier2IdMasked: string | null;
  address: string | null;
  state: string | null;
  addressProofType: string | null;
  documents: { document: boolean; selfie: boolean; addressProof: boolean };
  rejectionReason: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  duplicateCount: number;
};

export type UserDetail = {
  user: ApiUser;
  kyc: UserKyc | null;
  devices: UserDevice[];
  activity: UserActivity[];
  connectedApps: ConnectedApp[];
  recentLogins: UserActivity[];
};

export function listUsers(params: {
  page?: number;
  per_page?: number;
  search?: string;
  status?: "suspended";
} = {}): Promise<UserListResponse> {
  return api<ApiUser[]>("/users", { query: params });
}

export async function getUserStats(days = 30): Promise<UserStats> {
  const res = await api<UserStats>("/stats/users", { query: { days } });
  return res.data;
}

export async function getActiveUsersChart(days = 30): Promise<ActiveUsersChartData> {
  const res = await api<ActiveUsersChartData>("/stats/active-users-chart", {
    query: { days },
  });
  return res.data;
}

export async function listActivity(limit = 10): Promise<ActivityEntry[]> {
  const res = await api<ActivityEntry[]>("/activity", { query: { limit } });
  return res.data;
}

export async function getUser(id: number | string): Promise<UserDetail> {
  const res = await api<UserDetail>(`/users/${id}`);
  return res.data;
}

const post = (id: number, action: string) =>
  api<ApiUser | undefined>(`/users/${id}/${action}`, { method: "POST" });

export const suspendUser = (id: number) => post(id, "suspend");
export const unsuspendUser = (id: number) => post(id, "unsuspend");
export const revokeUserSessions = (id: number) => post(id, "revoke-sessions");
export const verifyUserEmail = (id: number) => post(id, "verify-email");
export const reviewUserKyc = (
  id: number,
  status: "verified" | "rejected",
  reason?: string,
) =>
  api<{ status: UserKyc["status"] }>(`/users/${id}/kyc`, {
    method: "POST",
    body: { status, ...(reason ? { reason } : {}) },
  });

export type AccountSettings = {
  registration_enabled: boolean;
  email_verification_required: boolean;
  maintenance_mode: boolean;
  support_email: string;
};

export async function getAccountSettings(): Promise<AccountSettings> {
  const res = await api<AccountSettings>("/settings");
  return res.data;
}

export async function updateAccountSettings(
  changes: Partial<AccountSettings>,
): Promise<AccountSettings> {
  const res = await api<AccountSettings>("/settings", { method: "POST", body: changes });
  return res.data;
}

export type CreateUserInput = {
  fullname: string;
  email: string;
  phone: string;
  password: string;
  account_type: AccountType;
  is_verified: boolean;
  send_welcome: boolean;
};

export async function createUser(input: CreateUserInput): Promise<ApiUser> {
  const res = await api<ApiUser>("/users", { method: "POST", body: input });
  return res.data;
}
