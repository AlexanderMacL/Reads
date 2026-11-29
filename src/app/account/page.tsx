import { requireUser } from "@/lib/auth";
import { PasswordForm } from "@/components/forms";

export const metadata = { title: "Account" };

export default async function AccountPage() {
  const user = await requireUser();
  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="h1">Account</h1>
      <div className="card space-y-1">
        <p><span className="font-semibold">Display name:</span> {user.display_name}</p>
        <p><span className="font-semibold">Username:</span> @{user.username}</p>
        {user.class_name && <p><span className="font-semibold">Class:</span> {user.class_name}</p>}
        <p className="muted pt-2">To change your name or class, ask your teacher.</p>
      </div>
      <div className="card space-y-3">
        <h2 className="h2">Change password</h2>
        <PasswordForm />
      </div>
    </div>
  );
}
