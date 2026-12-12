import { cn } from "@/components/ui/cn";

/** Floodlit stadium atmosphere drawn in SVG/CSS — no stock imagery needed. */
export function StadiumBackdrop({ imageUrl, className, intensity = "full" }: { imageUrl?: string | null; className?: string; intensity?: "full" | "soft" }) {
  return (
    <div className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)} aria-hidden>
      {imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-45" />
      )}
      <div className="absolute inset-0 bg-[radial-gradient(120%_80%_at_70%_110%,#16255a_0%,#0a1330_38%,#04060c_75%)] mix-blend-normal opacity-95" />
      {/* floodlight beams */}
      <div className={cn("absolute -left-[10%] -top-[30%] h-[140%] w-[38%] origin-top animate-beam bg-[linear-gradient(180deg,rgba(255,244,214,0.42),rgba(255,244,214,0)_70%)] blur-2xl [clip-path:polygon(45%_0,55%_0,100%_100%,0_100%)]", intensity === "soft" && "opacity-50")} />
      <div className={cn("absolute -right-[8%] -top-[30%] h-[140%] w-[34%] origin-top animate-beam bg-[linear-gradient(180deg,rgba(255,226,170,0.36),rgba(255,226,170,0)_65%)] blur-2xl [animation-delay:-4s] [clip-path:polygon(45%_0,55%_0,100%_100%,0_100%)]", intensity === "soft" && "opacity-50")} />
      {/* floodlight heads */}
      <div className="absolute left-[8%] top-6 hidden gap-1.5 sm:grid sm:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <span key={i} className="size-1.5 rounded-full bg-[#fff6dc] shadow-[0_0_14px_4px_rgba(255,240,200,0.65)]" />
        ))}
      </div>
      <div className="absolute right-[10%] top-6 hidden gap-1.5 sm:grid sm:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <span key={i} className="size-1.5 rounded-full bg-[#fff6dc] shadow-[0_0_14px_4px_rgba(255,240,200,0.6)]" />
        ))}
      </div>
      {/* ground: boundary rope, 30-yard circle and pitch in perspective */}
      <svg className="absolute inset-x-0 bottom-0 h-[55%] w-full" viewBox="0 0 1600 600" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="turf" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0d3b2a" stopOpacity="0" />
            <stop offset="0.55" stopColor="#0f4a32" stopOpacity="0.6" />
            <stop offset="1" stopColor="#06150f" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id="line" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#F3D27A" stopOpacity="0" />
            <stop offset="1" stopColor="#F3D27A" stopOpacity="0.75" />
          </linearGradient>
        </defs>
        <ellipse cx="1050" cy="700" rx="1150" ry="420" fill="url(#turf)" />
        <ellipse cx="1050" cy="700" rx="1100" ry="395" fill="none" stroke="url(#line)" strokeWidth="2.5" />
        <ellipse cx="1050" cy="700" rx="560" ry="210" fill="none" stroke="url(#line)" strokeWidth="2" strokeDasharray="10 14" />
        <path d="M1022 380 L1078 380 L1130 600 L970 600 Z" fill="#d8c08a" opacity="0.22" />
        <path d="M1014 420 H1086 M985 560 H1115" stroke="#F7F8FB" strokeOpacity="0.35" strokeWidth="2" />
      </svg>
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(4,6,12,0.88)_0%,rgba(4,6,12,0.4)_45%,rgba(4,6,12,0)_100%)]" />
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-ink to-transparent" />
    </div>
  );
}
