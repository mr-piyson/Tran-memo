import {
  ChartNoAxesCombinedIcon,
  MessageCircleIcon,
  PlusIcon,
  SettingsIcon,
  ShieldIcon,
  Trash2Icon,
} from "lucide-react";
import Logo from "@/assets/Logo";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";

interface AppSidebarProps {
  layoutDirection: "ltr" | "rtl";
  showAccounts: boolean;
  onEntities: () => void;
  onNewEntity: () => void;
  onReports: () => void;
  onTrash: () => void;
  onAccounts: () => void;
  onSettings: () => void;
}

export default function AppSidebar({
  layoutDirection,
  showAccounts,
  onEntities,
  onNewEntity,
  onReports,
  onTrash,
  onAccounts,
  onSettings,
}: AppSidebarProps) {
  const { setOpenMobile } = useSidebar();

  const run = (action: () => void) => {
    setOpenMobile(false);
    action();
  };

  return (
    // The sidebar is position:fixed, so it escapes the app shell's safe-area
    // padding. Re-apply it here (leading/top/bottom are the relevant edges).
    <Sidebar
      dir={layoutDirection}
      side={layoutDirection === "rtl" ? "right" : "left"}
      collapsible="icon"
      className="pt-[var(--safe-area-inset-top)] pb-[var(--safe-area-inset-bottom)] ps-[var(--safe-area-inset-left)]"
    >
      <SidebarHeader>
        <div className="flex items-center gap-2 px-1">
          <Logo
            width="26"
            height="30"
            primaryColor="var(--primary)"
            title=""
            className="shrink-0"
          />
          <div className="flex min-w-0 flex-col group-data-[collapsible=icon]:hidden">
            <span className="truncate text-sm font-semibold">Ledger</span>
            <span className="truncate text-xs text-sidebar-foreground/70">
              Invoice tracker
            </span>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Workspace</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton tooltip="Entities" isActive onClick={() => run(onEntities)}>
                  <MessageCircleIcon />
                  <span>Entities</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton tooltip="New entity" onClick={() => run(onNewEntity)}>
                  <PlusIcon />
                  <span>New entity</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton tooltip="Reports" onClick={() => run(onReports)}>
                  <ChartNoAxesCombinedIcon />
                  <span>Reports</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton tooltip="Trash" onClick={() => run(onTrash)}>
                  <Trash2Icon />
                  <span>Trash</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
              {showAccounts && (
                <SidebarMenuItem>
                  <SidebarMenuButton tooltip="Accounts" onClick={() => run(onAccounts)}>
                    <ShieldIcon />
                    <span>Accounts</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
              <SidebarMenuItem>
                <SidebarMenuButton tooltip="Settings" onClick={() => run(onSettings)}>
                  <SettingsIcon />
                  <span>Settings</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <div className="flex items-center gap-2 px-1">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sidebar-accent text-xs font-bold text-sidebar-accent-foreground">
            LG
          </div>
          <div className="flex min-w-0 flex-col group-data-[collapsible=icon]:hidden">
            <span className="truncate text-sm font-medium">Local profile</span>
            <span className="truncate text-xs text-sidebar-foreground/70">
              This device
            </span>
          </div>
        </div>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}
