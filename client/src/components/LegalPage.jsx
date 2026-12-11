import { useEffect } from 'react';

export const Todo = ({ children }) => <span className="todo">[{children}]</span>;

export default function LegalPage({ title, sections }) {
  useEffect(() => { document.title = `${title} | BorrowBox`; }, [title]);
  return (
    <div className="container page legal">
      <h1 className="page-title">{title}</h1>
      <p className="draft-note">
        This is a draft written for the BorrowBox project. It has not been reviewed by a lawyer. Highlighted items in square brackets must be filled in by the project owner before launch.
      </p>
      <p>Effective date: <Todo>EFFECTIVE DATE</Todo></p>
      {sections.map(([heading, body]) => (
        <section key={heading} aria-labelledby={heading.replace(/\W+/g, '-').toLowerCase()}>
          <h2 id={heading.replace(/\W+/g, '-').toLowerCase()}>{heading}</h2>
          {body}
        </section>
      ))}
    </div>
  );
}
