import React from 'react';
import { StudentTicket } from '../../components/StudentTicket';
import { Avatar } from '../../components/Avatar';
import { useLibraryColors } from '../../theme/library';

interface Props {
  firstname: string;
  lastname: string;
  username: string;
}

/**
 * Live "student ID card" preview pinned above the registration form (issue #38, design concept
 * "25 · Билет — корешок") — genuinely reflects what's been typed so far rather than showing fixed
 * sample data, including the empty state before the student has typed anything.
 */
export function StudentIdCard({ firstname, lastname, username }: Props) {
  const fullName = `${firstname} ${lastname}`.trim();
  const initials = `${firstname.trim().charAt(0)}${lastname.trim().charAt(0)}`.toUpperCase();

  const c = useLibraryColors();
  return (
    <StudentTicket
      name={fullName}
      detail={username ? `@${username}` : ''}
      renderAvatar={(size) => (
        <Avatar initials={initials} size={size} backgroundColor={c.spines[0]} textColor={c.cream} />
      )}
    />
  );
}
