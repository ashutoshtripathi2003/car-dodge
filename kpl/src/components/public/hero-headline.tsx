"use client";
import { motion, useReducedMotion } from "framer-motion";

/** The page's single orchestrated entrance: the headline rises line by line. */
export function HeroHeadline({ text }: { text: string }) {
  const reduce = useReducedMotion();
  const words = text.trim().split(/\s+/);
  // Break into ~3 lines for the stacked stadium-signage look.
  const lines: string[] = [];
  const per = Math.max(1, Math.ceil(words.length / 3));
  for (let i = 0; i < words.length; i += per) lines.push(words.slice(i, i + per).join(" "));
  return (
    <h1 className="font-display text-[clamp(3.6rem,12.5vw,10.5rem)] font-black uppercase leading-[0.84] tracking-[-0.01em] text-paper">
      {lines.map((line, i) => (
        <span key={i} className="block overflow-hidden pb-[0.04em]">
          <motion.span
            className="block"
            initial={reduce ? false : { y: "105%" }}
            animate={{ y: 0 }}
            transition={{ delay: 0.15 + i * 0.12, duration: 0.8, ease: [0.2, 0.9, 0.1, 1] }}
          >
            {line}
            {/* Keeps a word break in the text content, so the heading reads as one sentence. */}
            {i < lines.length - 1 ? " " : null}
          </motion.span>
        </span>
      ))}
    </h1>
  );
}
