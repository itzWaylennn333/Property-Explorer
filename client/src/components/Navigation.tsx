import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import '../styles/Navigation.css';
import {
  getAuth,
  reauthenticateWithCredential,
  EmailAuthProvider,
  updatePassword,
  AuthError
} from "firebase/auth";
import { getFirestore, doc, getDoc } from "firebase/firestore";
import { auth } from '../firebase';

const Navigation = () => {
  const navigate = useNavigate();
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [securityAnswer, setSecurityAnswer] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [storedAnswer, setStoredAnswer] = useState("");
  const [securityQuestion, setSecurityQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  const handleLogout = () => {
    localStorage.removeItem('token');
    navigate('/login');
  };

  const openPasswordModal = async () => {
    setShowPasswordModal(true);
    setError("");
    setSuccess("");
    setPasswordError("");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setSecurityAnswer("");
    
    // Fetch security question
    try {
      const user = auth.currentUser;
      if (user) {
        const db = getFirestore();
        const userDocRef = doc(db, "users", user.uid);
        const userDoc = await getDoc(userDocRef);

        if (userDoc.exists()) {
          const data = userDoc.data();
          if (data?.securityQuestion?.question) {
            setSecurityQuestion(data.securityQuestion.question);
            setStoredAnswer(data.securityQuestion.answer);
          }
        }
      }
    } catch (err) {
      console.error("Error fetching security question:", err);
    }
  };

  const closePasswordModal = () => {
    setShowPasswordModal(false);
  };

  // Password validation function
  const validatePassword = (password: string) => {
    const regex =
      /^(?=.*[a-zA-Z])(?=.*[0-9])(?=.*[!@#$%^&*])[A-Za-z0-9!@#$%^&*]{8,18}$/;
    return regex.test(password);
  };

  // Check password as user types
  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const password = e.target.value;
    setNewPassword(password);
    
    if (password) {
      if (!validatePassword(password)) {
        setPasswordError("Password must be 8-18 characters long and include letters, numbers, and special characters.");
      } else {
        setPasswordError("");
      }
    } else {
      setPasswordError("");
    }
  };

  const handleFormSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    
    // Check for specific required fields 
    if (!currentPassword) {
      setError("Current password is required");
      return;
    }
    
    if (!securityAnswer) {
      setError("Security answer is required");
      return;
    }
    
    if (!newPassword) {
      setError("New password is required");
      return;
    }
    
    if (!confirmPassword) {
      setError("Confirm password is required");
      return;
    }
    
    if (newPassword !== confirmPassword) {
      setError("New passwords don't match");
      return;
    }
    
    // Password length check
    if (newPassword.length < 8 || newPassword.length > 18) {
      setError("Password must be 8-18 characters long and include letters, numbers, and special characters.");
      return;
    }
    
    // Password character requirements check
    if (!/[a-zA-Z]/.test(newPassword)) {
      setError("Password must contain at least one letter");
      return;
    }
    
    if (!/[0-9]/.test(newPassword)) {
      setError("Password must contain number");
      return;
    }
    
    if (!/[!@#$%^&*]/.test(newPassword)) {
      setError("Password must contain at least one special character");
      return;
    }
    
    if (securityAnswer.toLowerCase() !== storedAnswer.toLowerCase()) {
      setError("Wrong answer to security question");
      return;
    }
    
    setLoading(true);
    
    try {
      const user = auth.currentUser;
      if (!user || !user.email) {
        throw new Error("User not authenticated");
      }
      
      // Re-authenticate
      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, credential);
      
      // Update password
      await updatePassword(user, newPassword);
      
      setSuccess("Password updated successfully!");
      setTimeout(() => {
        closePasswordModal();
      }, 2000);
    } catch (err: unknown) {
      console.error("Password change error:", err);
      if (err instanceof Error) {
        const firebaseError = err as AuthError;
        if (firebaseError.code === "auth/wrong-password") {
          setError("Current password is incorrect");
        } else if (firebaseError.code === "auth/invalid-credential") {
          setError("Current password is incorrect");
        } else {
          setError(firebaseError.message || "Failed to update password");
        }
      } else {
        setError("Failed to update password");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <nav className="nav-container">
      <div className='nav-links-container'>
        <ul className="nav-links">
          <li><Link to="/home">Home</Link></li>
          <li><Link to="/real-estate-insights">Insights</Link></li>
          <li><Link to="/favorites">Favorites</Link></li>
          <li><button onClick={openPasswordModal} className="change-password-button">Change Password</button></li>
          <li><button onClick={handleLogout} className="logout-button">Logout</button></li>
        </ul>
      </div>
      
      {showPasswordModal && (
        <div className="password-modal-overlay">
          <div className="password-modal">
            <h2>Change Password</h2>
            {error && <div className="error-message">{error}</div>}
            {success && <div className="success-message">{success}</div>}
            <form onSubmit={handleFormSubmit} noValidate>
              <div className="form-group">
                <label className='change-password-question-text'>Current Password</label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
                <small className="input-helper-text">Enter your current password for verification</small>
              </div>
              <div className="form-group">
                <label className='change-password-question-text'>Security Question: {securityQuestion}</label>
                <input
                  type="text"
                  value={securityAnswer}
                  onChange={(e) => setSecurityAnswer(e.target.value)}
                  placeholder="Your answer"
                  required
                />
              </div>
              <div className="form-group">
                <label className='change-password-question-text'>New Password</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={handlePasswordChange}
                  className={passwordError ? "password-input-error" : ""}
                  required
                />
                {passwordError && (
                  <div className="password-requirements">
                    <p>Password must:</p>
                    <ul>
                      <li className={newPassword.length >= 8 && newPassword.length <= 18 ? "requirement-met" : ""}>
                        Be 8-18 characters long
                      </li>
                      <li className={/[a-zA-Z]/.test(newPassword) ? "requirement-met" : ""}>
                        Include at least one letter
                      </li>
                      <li className={/[0-9]/.test(newPassword) ? "requirement-met" : ""}>
                        Include at least one number
                      </li>
                      <li className={/[!@#$%^&*]/.test(newPassword) ? "requirement-met" : ""}>
                        Include at least one special character (!@#$%^&*)
                      </li>
                    </ul>
                  </div>
                )}
              </div>
              <div className="form-group">
                <label className='change-password-question-text'>Confirm New Password</label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
              <div className="modal-buttons">
                <button type="submit" disabled={loading}>
                  {loading ? "Processing..." : "Update Password"}
                </button>
                <button type="button" onClick={closePasswordModal}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </nav>
  );
};

export default Navigation;