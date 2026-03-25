import React, { useCallback, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { ThemeProvider } from './src/theme';
import { DataProvider, ThinkingIndicatorProvider } from './src/data';
import { RootNavigator } from './src/navigation';
import { SplashOverlay, ThinkingBar } from './src/components';

export default function App() {
  const [splashDone, setSplashDone] = useState(false);
  const handleSplashFinish = useCallback(() => setSplashDone(true), []);

  return (
    <ThemeProvider>
      <DataProvider>
        <ThinkingIndicatorProvider>
          <NavigationContainer>
            <StatusBar style="dark" />
            <RootNavigator />
          </NavigationContainer>
          <ThinkingBar />
          {!splashDone && <SplashOverlay onFinish={handleSplashFinish} />}
        </ThinkingIndicatorProvider>
      </DataProvider>
    </ThemeProvider>
  );
}
