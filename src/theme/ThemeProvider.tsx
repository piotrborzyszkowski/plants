import React, { createContext, useContext } from 'react';
import { Theme, lightTheme } from './theme';

const ThemeContext = createContext<Theme>(lightTheme);

interface ThemeProviderProps {
  theme?: Theme;
  children: React.ReactNode;
}

export const ThemeProvider: React.FC<ThemeProviderProps> = ({
  theme = lightTheme,
  children,
}) => {
  return (
    <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
  );
};

export const useTheme = (): Theme => useContext(ThemeContext);

