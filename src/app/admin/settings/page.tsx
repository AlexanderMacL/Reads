import { requireAdmin } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { getForbiddenWords } from "@/lib/moderation";
import { SettingsForm, TestScreeningForm, WordListForm } from "../forms";

export default async function AdminSettings() {
  await requireAdmin();
  const [settings, words] = await Promise.all([getSettings(), getForbiddenWords()]);
  return (
    <div className="space-y-6">
      <h1 className="h1">Settings</h1>
      <div className="card">
        <SettingsForm s={settings} hasApiKey={!!process.env.ANTHROPIC_API_KEY} />
      </div>
      <div className="card space-y-3">
        <h2 className="h2">Forbidden words list</h2>
        <p className="muted">
          {words.length} entries, stored encrypted in the database. Reviews and names containing any of these are held for you to check.
          It also blocks links, email addresses, phone numbers and @handles.
        </p>
        <WordListForm words={words.join("\n")} />
      </div>
      <div className="card space-y-3">
        <h2 className="h2">Test the screening</h2>
        <TestScreeningForm />
      </div>
    </div>
  );
}
