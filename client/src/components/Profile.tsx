import React, { useEffect, useState } from 'react';
import { auth, db } from '../firebase';
import { doc, onSnapshot, updateDoc } from 'firebase/firestore';
import Navigation from './Navigation';
import '../styles/Profile.css';

interface UserProfile {
  username: string;
  preferences: string[];
  lastActive: string;
}

const Profile = () => {
  const [profile, setProfile] = useState<UserProfile | null>(null);

  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;

    const unsubscribe = onSnapshot(doc(db, 'users', user.uid), (doc) => {
      setProfile(doc.data() as UserProfile);
    });

    return () => unsubscribe();
  }, []);

  const updatePreference = async (newPreference: string) => {
    const user = auth.currentUser;
    if (!user || !profile) return;

    const userRef = doc(db, 'users', user.uid);
    await updateDoc(userRef, {
      preferences: [...profile.preferences, newPreference],
      lastActive: new Date().toISOString()
    });
  };

  return (
    <div>
      <Navigation />
      <div className="profile-container">
        <h1>User Profile</h1>
        {profile && (
          <>
            <h2>Welcome, {profile.username}</h2>
            <h3>Your Preferences:</h3>
            <ul>
              {Array.isArray(profile.preferences) ? (
                profile.preferences.map((pref, index) => (
                  <li key={index}>{pref}</li>
                ))
              ) : (
                <li>No preferences found</li>
              )}
            </ul>
            <p>Last active: {new Date(profile.lastActive).toLocaleDateString()}</p>
            <button onClick={() => updatePreference('new preference')}>
              Add Preference
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default Profile;
