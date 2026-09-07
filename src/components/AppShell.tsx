import { StudioNavigation } from "./studio/StudioNavigation";

export function AppShell({ children }: { children: React.ReactNode }) {
  return <StudioNavigation>{children}</StudioNavigation>;
}
