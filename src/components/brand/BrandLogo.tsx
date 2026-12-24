import Link from "next/link";
import { Zap } from "lucide-react";

export function BrandLogo({
  size = "md",
  showText = true,
  href,
}: {
  size?: "sm" | "md" | "lg";
  showText?: boolean;
  href?: string;
}) {
  const box =
    size === "sm"
      ? "w-7 h-7 rounded-lg"
      : size === "lg"
        ? "w-11 h-11 rounded-2xl"
        : "w-9 h-9 rounded-xl";

  const content = (
    <div className="inline-flex items-center gap-2.5">
      <div
        className={`${box} btn-pink-glow text-white flex items-center justify-center`}
      >
        <Zap className="w-4 h-4 fill-white/20" />
      </div>
      {showText && (
        <span className="font-bold text-base tracking-tight bg-gradient-to-r from-white via-pink-100 to-pink-400 bg-clip-text text-transparent">
          Marketall (Vipee)
        </span>
      )}
    </div>
  );

  if (href) {
    return <Link href={href}>{content}</Link>;
  }
  return content;
}
