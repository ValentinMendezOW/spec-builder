import { redirect } from "next/navigation";

/** Retain old bookmarks without maintaining a second BRD viewer. */
export default async function ExampleBrdRedirect({
  searchParams,
}: {
  searchParams: Promise<{ project?: string }>;
}) {
  const { project } = await searchParams;
  redirect(
    typeof project === "string"
      ? `/?project=${encodeURIComponent(project)}&view=dashboard`
      : "/?view=dashboard",
  );
}
