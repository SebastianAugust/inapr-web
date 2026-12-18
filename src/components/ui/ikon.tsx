import type { SVGProps } from "react";

type IkonProps = SVGProps<SVGSVGElement> & { ukuran?: number };

function Dasar({ ukuran = 20, children, ...props }: IkonProps) {
  return (
    <svg
      width={ukuran}
      height={ukuran}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export const IkonCentang = (p: IkonProps) => (
  <Dasar {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Dasar>
);

export const IkonPanahKanan = (p: IkonProps) => (
  <Dasar {...p}>
    <path d="M4 12h15M13 6l6 6-6 6" />
  </Dasar>
);

export const IkonPanahKiri = (p: IkonProps) => (
  <Dasar {...p}>
    <path d="M20 12H5M11 6l-6 6 6 6" />
  </Dasar>
);

export const IkonSilang = (p: IkonProps) => (
  <Dasar {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Dasar>
);

export const IkonMenu = (p: IkonProps) => (
  <Dasar {...p}>
    <path d="M3 6.5h18M3 12h18M3 17.5h18" />
  </Dasar>
);

export const IkonChevronBawah = (p: IkonProps) => (
  <Dasar {...p}>
    <path d="M6 9l6 6 6-6" />
  </Dasar>
);

export const IkonBerkas = (p: IkonProps) => (
  <Dasar {...p}>
    <path d="M14 3H6.5A1.5 1.5 0 005 4.5v15A1.5 1.5 0 006.5 21h11a1.5 1.5 0 001.5-1.5V8z" />
    <path d="M14 3v5h5" />
  </Dasar>
);

export const IkonInfo = (p: IkonProps) => (
  <Dasar {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </Dasar>
);
