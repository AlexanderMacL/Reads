import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { LoginForm } from "@/components/forms";

export const metadata = { title: "Log in" };

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <div className="mx-auto max-w-sm space-y-4 py-6">
      <div className="text-center">
        <div className="text-5xl" aria-hidden>📚</div>
        <h1 className="h1 mt-2">Welcome back!</h1>
      </div>
      <div className="card">
        <LoginForm />
      </div>
      <p className="muted text-center">
        New here? <Link href="/signup" className="link">Create an account</Link>
        <br />
        Forgotten your password? Ask your teacher to reset it.
      </p>
    </div>
  );
}
