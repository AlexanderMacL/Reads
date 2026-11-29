import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { SignupForm } from "@/components/forms";

export const metadata = { title: "Create an account" };

export default async function SignupPage() {
  if (await getCurrentUser()) redirect("/");
  const settings = await getSettings();
  return (
    <div className="mx-auto max-w-md space-y-4 py-6">
      <div className="text-center">
        <div className="text-5xl" aria-hidden>🌱</div>
        <h1 className="h1 mt-2">Join the reading club</h1>
      </div>
      <div className="card">
        {settings.signup_enabled ? (
          <SignupForm />
        ) : (
          <p className="muted">Sign-ups are closed right now. Ask your teacher to make an account for you.</p>
        )}
      </div>
      <p className="muted text-center">
        Already have an account? <Link href="/login" className="link">Log in</Link>
      </p>
    </div>
  );
}
