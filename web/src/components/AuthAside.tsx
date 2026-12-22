import type { ReactNode } from 'react';

interface AuthAsideProps {
  eyebrow: string;
  title: string;
  text: string;
  points: string[];
  children?: ReactNode;
}

/** The ink-coloured story panel beside the sign-in and registration forms. */
export function AuthAside({ eyebrow, title, text, points, children }: AuthAsideProps) {
  return (
    <aside className="auth-aside">
      <div className="auth-aside-lines" aria-hidden="true" />
      <div className="auth-aside-content">
        <p className="eyebrow eyebrow--light">{eyebrow}</p>
        <h2>{title}</h2>
        <p className="auth-aside-text">{text}</p>
        <ul className="auth-points">
          {points.map((point) => (
            <li key={point}>
              <span className="auth-point-dot" aria-hidden="true" />
              {point}
            </li>
          ))}
        </ul>
        {children && <div className="auth-aside-extra">{children}</div>}
      </div>
    </aside>
  );
}
