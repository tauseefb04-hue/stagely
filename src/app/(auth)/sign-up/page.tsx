import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SignUpForm } from "@/components/auth-forms";
import { env } from "@/env";
import { getSessionUser } from "@/lib/session";

export const metadata = { title: "Create account" };
export const dynamic = "force-dynamic";

export default async function SignUpPage() {
  if (await getSessionUser()) redirect("/dashboard");
  return (
    <Suspense>
      <SignUpForm freeCredits={env().SIGNUP_FREE_CREDITS} />
    </Suspense>
  );
}
