import { StudioNavigation } from "./studio/StudioWorkspace";

export function AppShell({ children }: { children: React.ReactNode }) {
  return <StudioNavigation>{children}</StudioNavigation>;
}
