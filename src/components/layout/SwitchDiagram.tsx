/** Exploded key switch, viewed along the same axes as the cap on the brand mark. */
export default function SwitchDiagram() {
  return (
    <svg className="switch-diagram" viewBox="0 0 180 170" aria-hidden="true"
      fill="none" stroke="currentColor" strokeWidth="1" strokeLinejoin="round">
      <path d="M14 123l112-56M54 144l112-56M14 88l111 56M55 67l111 56M90 10v150"
        strokeDasharray="2 4" opacity=".45" />
      <g className="switch-base">
        <path d="M40 117l50-25 50 25v5l-50 25-50-25z" fill="var(--panel)" />
        <path d="M40 117l50 25 50-25M90 142v5M50 112v-12l40-20 40 20v12l-40 20z" fill="var(--panel)" />
        <path d="M50 100l40 20 40-20M90 120v12M55 103v6l10 5v-6M115 108v6l10-5v-6" />
        <path d="M65 100l25-13 25 13-25 13z" fill="var(--bg)" />
        <path d="M78 87v13l12 6 12-6V87" fill="var(--accent)" stroke="var(--accent)" />
      </g>
      <g className="switch-stem" stroke="var(--accent)">
        <path d="M69 77l21-11 21 11v11L90 99 69 88z" fill="var(--panel)" />
        <path d="M69 77l21 11 21-11M90 88v11M79 71v-7l7-4-6-3 6-3 5 3 6-3 6 3-6 3 6 3v7l-6 3-6-3-6 4z" fill="var(--accent)" />
      </g>
      <g className="switch-cap">
        <path d="M42 52l8-24L90 8l40 20 8 24v5L90 81 42 57z" fill="var(--panel)" />
        <path d="M50 28l40 20 40-20M90 48v33M42 52l48 24 48-24" />
        <path d="M71 27l12-6 5 10 6-11 4 11 11-5" strokeWidth="2.5" stroke="var(--fg)" />
        <path d="M94 51l34-17M94 55l35-18M94 59l36-18M94 63l37-19M94 67l38-19M94 71l39-20" opacity=".5" />
      </g>
    </svg>
  );
}
