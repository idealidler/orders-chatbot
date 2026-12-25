import type { SVGProps } from "react";
export {
  Check as CheckIcon,
  Code2 as CodeIcon,
  Copy as CopyIcon,
  Download as DownloadIcon,
  Moon as MoonIcon,
  RefreshCw as RefreshIcon,
  ArrowUp as SendIcon,
  Square as StopIcon,
  Sun as SunIcon,
  Trash2 as TrashIcon,
  X as CloseIcon,
} from "lucide-react";

export function BrandMarkIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <rect x="4" y="12" width="3.8" height="8" rx="1" fill="currentColor" opacity="0.55" />
      <rect x="10.1" y="5" width="3.8" height="15" rx="1" fill="currentColor" />
      <rect x="16.2" y="9" width="3.8" height="11" rx="1" fill="currentColor" opacity="0.82" />
    </svg>
  );
}
