import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { 
  getFirestore, 
  enableIndexedDbPersistence,
  FirestoreError 
} from 'firebase/firestore';
import { collection, addDoc, query, where, getDocs, deleteDoc, doc } from 'firebase/firestore';

interface PropertyData {
  blockNumber: string;
  name?: string;
  location?: string;
  street?: string;
  town?: string;
  addedAt?: string;
  transactionCount?: number;
}



const requiredEnvVars = [
  'REACT_APP_FIREBASE_API_KEY',
  'REACT_APP_FIREBASE_AUTH_DOMAIN',
  'REACT_APP_FIREBASE_PROJECT_ID',
  'REACT_APP_FIREBASE_STORAGE_BUCKET',
  'REACT_APP_FIREBASE_MESSAGING_SENDER_ID',
  'REACT_APP_FIREBASE_APP_ID',
] as const;

// Check for missing environment variables
requiredEnvVars.forEach(varName => {
  if (!process.env[varName]) {
    throw new Error(`Missing environment variable: ${varName}`);
  }
});

const firebaseConfig = {
  apiKey: process.env.REACT_APP_FIREBASE_API_KEY,
  authDomain: process.env.REACT_APP_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.REACT_APP_FIREBASE_PROJECT_ID,
  storageBucket: process.env.REACT_APP_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.REACT_APP_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Add auth state listener for debugging
auth.onAuthStateChanged((user) => {
  if (user) {
    console.log('User is signed in:', user.email);
  } else {
    console.log('User is signed out');
  }
});

export const db = getFirestore(app);

// Enable offline persistence with proper error typing
enableIndexedDbPersistence(db)
  .catch((error: FirestoreError) => {
    switch (error.code) {
      case 'failed-precondition':
        console.warn('Multiple tabs open, persistence enabled in first tab only');
        break;
      case 'unimplemented':
        console.warn('Browser doesn\'t support persistence');
        break;
      default:
        console.error('Persistence error:', error);
    }
  });

export default app;

export const isPropertyInFavorites = async (blockNumber: string): Promise<boolean> => {
  const user = auth.currentUser;
  if (!user) return false;
  
  const favoritesRef = collection(db, 'users', user.uid, 'favorites');
  const q = query(favoritesRef, where('blockNumber', '==', blockNumber));
  const querySnapshot = await getDocs(q);
  
  return !querySnapshot.empty;
};

// Add a property to favorites
export const addToFavorites = async (propertyData: PropertyData): Promise<void> => {
  const user = auth.currentUser;
  if (!user) throw new Error('User not authenticated');
  
  const favoritesRef = collection(db, 'users', user.uid, 'favorites');
  await addDoc(favoritesRef, {
    ...propertyData,
    createdAt: new Date().toISOString()
  });
};

// Remove a property from favorites
export const removeFromFavorites = async (blockNumber: string): Promise<void> => {
  const user = auth.currentUser;
  if (!user) throw new Error('User not authenticated');
  
  const favoritesRef = collection(db, 'users', user.uid, 'favorites');
  const q = query(favoritesRef, where('blockNumber', '==', blockNumber));
  const querySnapshot = await getDocs(q);
  
  if (querySnapshot.empty) return;
  
  const docToDelete = querySnapshot.docs[0];
  await deleteDoc(doc(db, 'users', user.uid, 'favorites', docToDelete.id));
};