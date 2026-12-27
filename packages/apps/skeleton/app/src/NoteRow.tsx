import type { ReactNode } from 'react';
import type { NavLinkProps } from '@sempods/app-ui';

export function NoteRow({
  link,
  name,
  children,
}: {
  readonly link: NavLinkProps;
  readonly name: string;
  readonly children?: ReactNode;
}) {
  return (
    <li className="py-1">
      <a
        className="grid min-h-11 content-center gap-1 rounded-(--sempods-radius) p-2 wrap-anywhere hover:bg-(--muted)"
        {...link}
      >
        <span>{name}</span>
        <span className="flex flex-wrap gap-2 empty:hidden">{children}</span>
      </a>
    </li>
  );
}
