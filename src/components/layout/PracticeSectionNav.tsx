import { Link, useLocation } from "react-router-dom";
import { motion } from "motion/react";
import { SPRING_SNAPPY } from "../ui/Motion";

const PRACTICE_SECTIONS = [
  { to: "/practice", label: "Exercises" },
  { to: "/revision", label: "Flashcards & Revision" },
  { to: "/mistakes", label: "Mistake Notebook" },
] as const;

export default function PracticeSectionNav() {
  const { pathname } = useLocation();
  return (
    <nav className="currio-seg practice-section-nav" aria-label="Practice sections">
      {PRACTICE_SECTIONS.map((item) => {
        const active =
          pathname === item.to || pathname.startsWith(item.to + "/");
        return (
          <Link
            key={item.to}
            to={item.to}
            className="currio-seg-btn"
            aria-current={active ? "page" : undefined}
          >
            {active && (
              <motion.span
                layoutId="practice-section-pill"
                className="currio-seg-thumb"
                transition={SPRING_SNAPPY}
                aria-hidden="true"
              />
            )}
            <span className="currio-seg-label">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
