import { useEffect, useState } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './app/auth';
import { useAuth } from './app/useAuth';
import { SplashScreen } from './components/SplashScreen';
import { AppRoutes } from './routes/AppRoutes';

const SPLASH_SEEN_KEY = 'nataj_splash_seen';

function AppViewport() {
  const { isInitializing } = useAuth();
  const [showIntroSplash, setShowIntroSplash] = useState<boolean>(() => {
    if (import.meta.env.MODE === 'test' || typeof window === 'undefined') {
      return false;
    }
    return window.sessionStorage.getItem(SPLASH_SEEN_KEY) !== '1';
  });

  useEffect(() => {
    if (!showIntroSplash) {
      return;
    }
    const timer = window.setTimeout(() => {
      window.sessionStorage.setItem(SPLASH_SEEN_KEY, '1');
      setShowIntroSplash(false);
    }, 2500);

    return () => {
      window.clearTimeout(timer);
    };
  }, [showIntroSplash]);

  if (isInitializing || showIntroSplash) {
    return <SplashScreen />;
  }

  return <AppRoutes />;
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppViewport />
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
