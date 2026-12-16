import { Suspense } from "react";
import { Auth } from "@/components/Auth";
export default function Page() {
  return (
    <Suspense>
      <Auth mode="signup" />
    </Suspense>
  );
}
