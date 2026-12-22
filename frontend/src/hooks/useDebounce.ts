import { useEffect, useState } from "react";
export default function useDebounce(value: string) {
  const [v, set] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => set(value), 230);
    return () => clearTimeout(t);
  }, [value]);
  return v;
}
