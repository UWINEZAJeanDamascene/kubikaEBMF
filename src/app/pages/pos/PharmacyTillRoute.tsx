import { Layout } from "@/app/layout/Layout";
import { PosTillLayout } from "@/app/pos-auth/PosTillLayout";
import { usePosAuth } from "@/app/pos-auth/PosAuthProvider";
import PharmacyTillPage from "./PharmacyTillPage";

export default function PharmacyTillRoute() {
  const { binding, session, sessionToken } = usePosAuth();
  const hasActiveSession = Boolean(binding && sessionToken && session?.status === "active");

  if (!hasActiveSession) {
    return <PharmacyTillPage />;
  }

  return (
    <Layout>
      <PosTillLayout embedded>
        <PharmacyTillPage />
      </PosTillLayout>
    </Layout>
  );
}
