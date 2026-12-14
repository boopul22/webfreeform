import { Badge, StatusText } from "../ui/badge";

/**
 * Pills only when the state needs attention (owner, 2026-12-12). Normal "Active" is quiet text with a small dot;
 * Paused / Blocked get a pill (copy dictionary: Pause / Paused / Resume).
 */
export function FormStatusBadge({ status }: { status: string }) {
  if (status === "active") return <StatusText>Active</StatusText>;
  if (status === "paused")
    return (
      <Badge variant="warning" dot>
        Paused
      </Badge>
    );
  return (
    <Badge variant="danger" dot>
      Blocked
    </Badge>
  );
}
