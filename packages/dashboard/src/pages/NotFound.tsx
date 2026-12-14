import { SearchX } from "lucide-react";
import { Link } from "react-router";
import { EmptyState, PageHeader } from "../components/app/States";
import { Button } from "../components/ui/button";

export default function NotFound() {
  return (
    <>
      <PageHeader title="Page not found" />
      <EmptyState
        icon={<SearchX />}
        title="Page not found"
        action={
          <Button asChild size="pillLg">
            <Link to="/">Back to dashboard</Link>
          </Button>
        }
      >
        It doesn&apos;t exist or has moved.
      </EmptyState>
    </>
  );
}
