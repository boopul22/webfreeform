import { AuthLayout } from "../components/app/AuthLayout";

/** /u/:token: placeholder. One-click unsubscribe from notification emails arrives with the notification footer links. */
export default function Unsubscribe() {
  return (
    <AuthLayout>
      <h1 className="text-xl font-[590] tracking-[-0.012em] text-paper">Unsubscribe</h1>
      <p className="mt-2 text-sm text-fog">
        One-click unsubscribe is coming soon. Until then, reply to the notification email or ask the form owner to remove your address, and they
        will stop at once.
      </p>
    </AuthLayout>
  );
}
