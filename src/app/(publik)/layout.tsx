import { PublikShell } from "@/components/layout";

export default function LayoutPublik({ children }: LayoutProps<"/">) {
  return <PublikShell>{children}</PublikShell>;
}
