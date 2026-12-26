export const instant = false;

/** Each admin page draws its own header, with its title and actions. */
export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <main className="min-w-0 flex-1">{children}</main>;
}
