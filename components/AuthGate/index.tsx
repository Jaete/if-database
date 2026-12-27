'use client';

import { useEffect } from 'react';
import { useAuth } from '@/app/context/AuthContext';
import { restoreThemePreference } from '@/hooks/useThemePreference';
import LoginModal from '@/components/LoginModal';
import NavDrawer from '@/components/NavDrawer';
import NavDrawerToggle from '@/components/NavDrawerToggle';

interface IProps {
  children: React.ReactNode;
}

const AuthGate = ({ children }: IProps) => {
  const { isAuthenticated, isLoading } = useAuth();

  useEffect(restoreThemePreference, []);

  if (isLoading || !isAuthenticated) {
    return <LoginModal />;
  }

  return (
    <>
      <NavDrawerToggle />
      <NavDrawer />
      {children}
    </>
  );
};

export default AuthGate;
