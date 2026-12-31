import { createContext, useContext } from 'react';

export interface Me { id: string; full_name: string; email: string | null; phones: string[]; role: 'ADMIN' | 'TECHNICIAN' | 'VIEWER'; active: boolean; is_system?: boolean }

export const MeContext = createContext<Me | null>(null);
export const useMe = () => useContext(MeContext)!;

export const USER_DOMAIN = '@usuarios.tecniexpress.netlify.app';
