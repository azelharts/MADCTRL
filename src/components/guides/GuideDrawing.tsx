import { LAYOUT_ROWS } from '../../engine/layout';

const rows = LAYOUT_ROWS.map(row => row.map(key => key[1]));

function BoardDrawing() {
  return (
    <>
      <path d="M182 49l-16-14q-6-5-19-2l-43 11q-16 4-24-3L68 30" strokeWidth="3" />
      <path d="M49 14l12-3 13 12-12 4zM62 27v6l12-4v-6M49 14v6l13 13M51 14l-6-5 8-2 6 5" />
      <g transform="matrix(1 -.25 .87 .76 21 90)">
        <path d="M0 0h198v72H0z" fill="var(--panel)" />
        <path d="M0 72l-10 11h198l10-11M-10 83V11L0 0" />
        {rows.map((row, r) => row.map((width, c) => (
          <rect key={r + '-' + c} x={5 + row.slice(0,c).reduce((a,b) => a + b, 0) * 11.8}
            y={5 + r * 12.6} width={width * 11.8 - 2.2} height={10} rx={1.6}
            className={(r === 4 && c === 3) || (r === 0 && !c) ? 'diagram-accent' : ''} />
        )))}
      </g>
    </>
  );
}

function LockDrawing() {
  return (
    <>
      <path strokeDasharray="4 4" d="M38 96l146 73M262 96l-146 73M48 151l196-98M55 55l196 98"/>
      <path fill="var(--panel)" d="M61 119l89-44 89 44v9l-89 44-89-44z" />
      <path d="M61 119l89 44 89-44M150 163v9M80 119l70-34 70 34-70 34z"/>
      <path d="M121 80V48q0-22 24-28 33-6 33 30v23" strokeWidth="13" />
      <path d="M121 80V48q0-22 24-28 33-6 33 30v23" stroke="var(--bg)" strokeWidth="10" />
      <path fill="var(--panel)" d="M107 77l61-30 25 12v55l-61 30-25-12z" />
      <path d="M107 77l25 12 61-30M132 89v55M112 87l14 7m-14 0 14 7m-14 0 14 7m-14 0 14 7m-14 0 14 7" />
      <path className="diagram-accent" d="M158 109a7 9 30 1 1 8-4l2 10-12 6z" />
    </>
  );
}

export default function GuideDrawing({ page }: { page: 'setup' | 'privacy' }) {
  return (
    <svg className="guide-drawing" viewBox="0 0 300 188" aria-hidden="true"
      fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round">
      {page === 'setup' ? <BoardDrawing /> : <LockDrawing />}
    </svg>
  );
}
