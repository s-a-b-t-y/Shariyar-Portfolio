'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, testConnection } from '@/lib/firebase/client';
import {
  fetchFirestorePortfolio,
  type FirestorePortfolioSnapshot,
} from '@/lib/firebase/portfolio';
import { ErrorBoundary } from './ErrorBoundary';

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  remotePortfolio: FirestorePortfolioSnapshot | null;
}

const FirebaseContext = createContext<FirebaseContextValue>({
  user: null,
  authReady: false,
  remotePortfolio: null,
});

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [remotePortfolio, setRemotePortfolio] =
    useState<FirestorePortfolioSnapshot | null>(null);

  useEffect(() => {
    void testConnection();
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady) return;
    let active = true;
    fetchFirestorePortfolio()
      .then((snapshot) => {
        if (active && snapshot.hasRemoteData) {
          setRemotePortfolio(snapshot);
        }
      })
      .catch((error) => {
        console.error('Firestore portfolio sync check failed:', error);
      });
    return () => {
      active = false;
    };
  }, [authReady, user?.uid]);

  return (
    <ErrorBoundary>
      <FirebaseContext.Provider value={{ user, authReady, remotePortfolio }}>
        {children}
      </FirebaseContext.Provider>
    </ErrorBoundary>
  );
}

export function useFirebasePortfolio() {
  return useContext(FirebaseContext);
}
