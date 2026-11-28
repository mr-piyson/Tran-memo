import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import type { Entity } from "@/lib/db/store";
import { cn } from "@/lib/utils";

export const isDefaultAvatar = (emoji: string | null | undefined) =>
  !emoji || emoji === "💬";

const avatarSizeClasses = {
  sm: "size-8 text-[34px]",
  md: "size-[42px] text-[44px]",
  lg: "size-[52px] text-[60px]",
} as const;

export function EntityAvatar({
  emoji,
  size = "md",
  className,
}: {
  emoji: string | null | undefined;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const isDefault = isDefaultAvatar(emoji);
  const avatarSize = size === "md" ? "default" : size;
  return (
    <Avatar
      size={avatarSize}
      className={cn(
        "relative shrink-0 overflow-hidden rounded-full after:hidden",
        avatarSizeClasses[size],
        isDefault ? "bg-avatar-bg shadow-none" : "bg-transparent shadow-none",
        className,
      )}
    >
      {isDefault && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0">
          <span className="absolute left-1/2 top-[22%] size-[34%] -translate-x-1/2 rounded-full bg-avatar-mark" />
          <span className="absolute left-1/2 top-[60%] h-[60%] w-[68%] -translate-x-1/2 rounded-full bg-avatar-mark" />
        </span>
      )}
      <AvatarFallback
        className={cn(
          "bg-transparent leading-none !text-[inherit]",
          isDefault ? "text-transparent" : "text-inherit",
        )}
      >
        {isDefault ? "" : emoji}
      </AvatarFallback>
    </Avatar>
  );
}

export function AvatarForEntity({
  entity,
  size = "md",
}: {
  entity: Entity;
  size?: "sm" | "md" | "lg";
}) {
  return <EntityAvatar emoji={entity.emoji} size={size} />;
}
