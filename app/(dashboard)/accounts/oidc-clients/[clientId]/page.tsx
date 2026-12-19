import OidcClientDetailPage from "../oidc-client-detail-page";

export default async function OidcClientDetailRoute({
  params,
}: {
  params: Promise<{ clientId: string }>;
}) {
  const { clientId } = await params;
  return <OidcClientDetailPage clientId={clientId} />;
}
